package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"crypto/tls"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

const (
	dataRoot            = "/data/tern"
	shareRoot           = "/data/shares"
	isoRoot             = "/data/isos"
	vmRoot              = "/data/vms"
	appRoot             = "/data/tern/apps"
	passwordFn          = "/data/tern/first-login.txt"
	nasIDFn             = "/data/tern/nas-id"
	allowedOriginsFn    = "/data/tern/allowed-origins.txt"
	authFn              = "/data/tern/auth.json"
	certFn              = "/data/tern/tls/server.crt"
	keyFn               = "/data/tern/tls/server.key"
	listenAddr          = ":8443"
	ultraLowPowerScript = "/usr/bin/tern-ultra-low-power"
)

type authRecord struct {
	Salt       string `json:"salt"`
	Hash       string `json:"hash"`
	Iterations int    `json:"iterations"`
}

type session struct{ expires time.Time }
type server struct {
	mu       sync.RWMutex
	sessions map[string]session
	started  time.Time
	password authRecord
	nasID    string
}

type loginRequest struct {
	Password string `json:"password"`
}
type changePasswordRequest struct {
	Current  string `json:"current"`
	Password string `json:"password"`
}
type composeRequest struct {
	Name    string `json:"name"`
	Compose string `json:"compose"`
}
type nameRequest struct {
	Name string `json:"name"`
}
type pullRequest struct {
	Image string `json:"image"`
}
type vmCreateRequest struct {
	Name     string `json:"name"`
	MemoryMB int    `json:"memory_mb"`
	CPUs     int    `json:"cpus"`
	DiskGB   int    `json:"disk_gb"`
	ISO      string `json:"iso"`
}
type vmActionRequest struct {
	ID string `json:"id"`
}
type serviceRequest struct {
	Service string `json:"service"`
	Enabled bool   `json:"enabled"`
}
type powerRequest struct {
	Action string `json:"action"`
}
type urlImportRequest struct {
	URL  string `json:"url"`
	Name string `json:"name"`
}
type fileItem struct {
	Name     string `json:"name"`
	IsDir    bool   `json:"is_dir"`
	Size     int64  `json:"size"`
	Modified string `json:"modified"`
}
type dockerContainer struct {
	ID     string            `json:"Id"`
	Names  []string          `json:"Names"`
	Image  string            `json:"Image"`
	State  string            `json:"State"`
	Status string            `json:"Status"`
	Labels map[string]string `json:"Labels"`
	Ports  []struct {
		PrivatePort int    `json:"PrivatePort"`
		PublicPort  int    `json:"PublicPort"`
		Type        string `json:"Type"`
	} `json:"Ports"`
}

func main() {
	if err := os.MkdirAll(dataRoot, 0700); err != nil {
		log.Fatal(err)
	}
	if err := os.MkdirAll(shareRoot, 0750); err != nil {
		log.Fatal(err)
	}
	if err := os.MkdirAll(vmRoot, 0750); err != nil {
		log.Fatal(err)
	}
	if err := os.MkdirAll(appRoot, 0750); err != nil {
		log.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Dir(certFn), 0700); err != nil {
		log.Fatal(err)
	}

	a := &server{sessions: make(map[string]session), started: time.Now()}
	var err error
	a.nasID, err = loadOrCreateNASID()
	if err != nil {
		log.Fatalf("NAS identity setup: %v", err)
	}
	if err := a.loadOrCreateAuth(); err != nil {
		log.Fatalf("auth setup: %v", err)
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/api/health", a.health)
	mux.HandleFunc("/api/auth/login", a.login)
	mux.HandleFunc("/api/auth/logout", a.logout)
	mux.HandleFunc("/api/auth/me", a.authMe)
	mux.HandleFunc("/api/auth/change", a.changePassword)
	mux.HandleFunc("/api/status", a.protect(a.status))
	mux.HandleFunc("/api/files/list", a.protect(a.filesList))
	mux.HandleFunc("/api/files/upload", a.protect(a.filesUpload))
	mux.HandleFunc("/api/files/import-url", a.protect(a.filesImportURL))
	mux.HandleFunc("/api/files/download", a.protect(a.filesDownload))
	mux.HandleFunc("/api/files/delete", a.protect(a.filesDelete))
	mux.HandleFunc("/api/files/mkdir", a.protect(a.filesMkdir))
	mux.HandleFunc("/api/apps", a.protect(a.apps))
	mux.HandleFunc("/api/apps/up", a.protect(a.appsUp))
	mux.HandleFunc("/api/apps/down", a.protect(a.appsDown))
	mux.HandleFunc("/api/docker/pull", a.protect(a.dockerPull))
	mux.HandleFunc("/api/registry/search", a.protect(a.registrySearch))
	mux.HandleFunc("/api/isos", a.protect(a.isos))
	mux.HandleFunc("/api/isos/upload", a.protect(a.isoUpload))
	mux.HandleFunc("/api/isos/import-url", a.protect(a.isoImportURL))
	mux.HandleFunc("/api/vms", a.protect(a.vms))
	mux.HandleFunc("/api/vms/create", a.protect(a.vmCreate))
	mux.HandleFunc("/api/vms/start", a.protect(a.vmStart))
	mux.HandleFunc("/api/vms/stop", a.protect(a.vmStop))
	mux.HandleFunc("/api/services", a.protect(a.services))
	mux.HandleFunc("/api/power", a.protect(a.power))
	mux.HandleFunc("/api/power/ultra-low", a.protect(a.ultraLowPower))
	mux.HandleFunc("/api/logs", a.protect(a.logs))
	mux.Handle("/", http.FileServer(http.Dir("/usr/share/tern/web")))

	srv := &http.Server{Addr: listenAddr, Handler: securityHeaders(mux), ReadHeaderTimeout: 8 * time.Second, ReadTimeout: 45 * time.Minute, WriteTimeout: 10 * time.Minute, IdleTimeout: 90 * time.Second, MaxHeaderBytes: 1 << 20}
	cert, err := tls.LoadX509KeyPair(certFn, keyFn)
	if err != nil {
		log.Fatalf("TLS certificate unavailable (%s, %s): %v", certFn, keyFn, err)
	}
	srv.TLSConfig = &tls.Config{MinVersion: tls.VersionTLS12, Certificates: []tls.Certificate{cert}}
	ln, err := net.Listen("tcp", listenAddr)
	if err != nil {
		log.Fatal(err)
	}
	tlsListener := tls.NewListener(ln, srv.TLSConfig)
	log.Printf("TernOS management UI listening on https://0.0.0.0%s", listenAddr)
	if err := srv.Serve(tlsListener); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'")
		origin := strings.TrimSpace(r.Header.Get("Origin"))
		if origin != "" && isAllowedBrowserOrigin(origin) {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
			w.Header().Set("Access-Control-Max-Age", "600")
			w.Header().Add("Vary", "Origin")
		}
		if r.Method == http.MethodOptions {
			if origin == "" || !isAllowedBrowserOrigin(origin) {
				http.Error(w, "Origin rejected", http.StatusForbidden)
				return
			}
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// Browser-origin allowlisting is deliberately exact-match only. Set TERN_ALLOWED_ORIGINS
// or place one HTTPS origin per line in /data/tern/allowed-origins.txt. No wildcards.
func isAllowedBrowserOrigin(origin string) bool {
	if _, err := urlParse(origin); err != nil {
		return false
	}
	allowed := []string{"https://headless-hzpkppultqy-olliee2121-140a.wix-site-host.com"}
	if raw := strings.TrimSpace(os.Getenv("TERN_ALLOWED_ORIGINS")); raw != "" {
		allowed = append(allowed, strings.Split(raw, ",")...)
	}
	if b, err := os.ReadFile(allowedOriginsFn); err == nil {
		for _, line := range strings.Split(string(b), "\n") {
			line = strings.TrimSpace(line)
			if line != "" && !strings.HasPrefix(line, "#") {
				allowed = append(allowed, line)
			}
		}
	}
	for _, value := range allowed {
		if strings.TrimRight(strings.TrimSpace(value), "/") == strings.TrimRight(origin, "/") {
			return true
		}
	}
	return false
}

func loadOrCreateNASID() (string, error) {
	if b, err := os.ReadFile(nasIDFn); err == nil {
		id := strings.TrimSpace(string(b))
		if len(id) >= 12 && len(id) <= 64 {
			return id, nil
		}
		return "", fmt.Errorf("invalid NAS identity file")
	} else if !os.IsNotExist(err) {
		return "", err
	}
	raw := make([]byte, 12)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}
	id := "TERN-" + strings.ToUpper(hex.EncodeToString(raw))
	if err := os.WriteFile(nasIDFn, []byte(id+"\n"), 0600); err != nil {
		return "", err
	}
	return id, nil
}

func (s *server) loadOrCreateAuth() error {
	b, err := os.ReadFile(authFn)
	if err == nil {
		return json.Unmarshal(b, &s.password)
	}
	if !os.IsNotExist(err) {
		return err
	}
	pw, err := os.ReadFile(passwordFn)
	if err != nil {
		return fmt.Errorf("no admin password found; first boot must create %s", passwordFn)
	}
	s.password = makeRecord(strings.TrimSpace(string(pw)))
	return writeJSONSecure(authFn, s.password)
}

func makeRecord(password string) authRecord {
	salt := make([]byte, 24)
	if _, err := rand.Read(salt); err != nil {
		log.Fatal(err)
	}
	const iterations = 180000
	hash := pbkdf2([]byte(password), salt, iterations, 32)
	return authRecord{Salt: base64.RawStdEncoding.EncodeToString(salt), Hash: base64.RawStdEncoding.EncodeToString(hash), Iterations: iterations}
}

// PBKDF2-HMAC-SHA256. Kept local so the appliance auth path has no network/module dependency.
func pbkdf2(password, salt []byte, iterations, keyLen int) []byte {
	out := make([]byte, 0, keyLen)
	for block := uint32(1); len(out) < keyLen; block++ {
		msg := make([]byte, len(salt)+4)
		copy(msg, salt)
		msg[len(salt)] = byte(block >> 24)
		msg[len(salt)+1] = byte(block >> 16)
		msg[len(salt)+2] = byte(block >> 8)
		msg[len(salt)+3] = byte(block)
		h := hmacSHA256(password, msg)
		u := h
		t := append([]byte(nil), h...)
		for i := 1; i < iterations; i++ {
			u = hmacSHA256(password, u)
			for j := range t {
				t[j] ^= u[j]
			}
		}
		out = append(out, t...)
	}
	return out[:keyLen]
}

func hmacSHA256(key, message []byte) []byte {
	const block = 64
	k := make([]byte, block)
	if len(key) > block {
		sum := sha256.Sum256(key)
		copy(k, sum[:])
	} else {
		copy(k, key)
	}
	ipad, opad := make([]byte, block), make([]byte, block)
	for i := 0; i < block; i++ {
		ipad[i] = k[i] ^ 0x36
		opad[i] = k[i] ^ 0x5c
	}
	inner := append(ipad, message...)
	sum := sha256.Sum256(inner)
	outer := append(opad, sum[:]...)
	final := sha256.Sum256(outer)
	return final[:]
}

func writeJSONSecure(path string, value any) error {
	b, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, b, 0600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

func (s *server) passwordMatches(password string) bool {
	salt, e1 := base64.RawStdEncoding.DecodeString(s.password.Salt)
	expected, e2 := base64.RawStdEncoding.DecodeString(s.password.Hash)
	if e1 != nil || e2 != nil || s.password.Iterations < 10000 {
		return false
	}
	actual := pbkdf2([]byte(password), salt, s.password.Iterations, len(expected))
	return subtle.ConstantTimeCompare(actual, expected) == 1
}

func (s *server) login(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		method(w)
		return
	}
	if !s.originOK(r) {
		http.Error(w, "Origin rejected", http.StatusForbidden)
		return
	}
	var req loginRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	s.mu.RLock()
	validPassword := len(req.Password) >= 1 && len(req.Password) <= 1024 && s.passwordMatches(req.Password)
	s.mu.RUnlock()
	if !validPassword {
		http.Error(w, "Invalid login", http.StatusUnauthorized)
		return
	}
	token := make([]byte, 32)
	if _, err := rand.Read(token); err != nil {
		http.Error(w, "Session creation failed", 500)
		return
	}
	key := base64.RawURLEncoding.EncodeToString(token)
	s.mu.Lock()
	s.sessions[key] = session{expires: time.Now().Add(12 * time.Hour)}
	s.mu.Unlock()
	http.SetCookie(w, &http.Cookie{Name: "tern_session", Value: key, Path: "/", HttpOnly: true, Secure: true, SameSite: http.SameSiteStrictMode, Expires: time.Now().Add(12 * time.Hour), MaxAge: 43200})
	jsonResponse(w, map[string]any{"ok": true, "token": key, "expires_at": time.Now().Add(12 * time.Hour).Format(time.RFC3339)})
}

func (s *server) logout(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		method(w)
		return
	}
	if !s.originOK(r) {
		http.Error(w, "Origin rejected", http.StatusForbidden)
		return
	}
	key := ""
	authorization := strings.TrimSpace(r.Header.Get("Authorization"))
	if strings.HasPrefix(strings.ToLower(authorization), "bearer ") {
		key = strings.TrimSpace(authorization[7:])
	}
	if key == "" {
		if c, err := r.Cookie("tern_session"); err == nil {
			key = c.Value
		}
	}
	if key != "" {
		s.mu.Lock()
		delete(s.sessions, key)
		s.mu.Unlock()
	}
	http.SetCookie(w, &http.Cookie{Name: "tern_session", Value: "", Path: "/", HttpOnly: true, Secure: true, SameSite: http.SameSiteStrictMode, MaxAge: -1})
	jsonResponse(w, map[string]any{"ok": true})
}

func (s *server) authMe(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		method(w)
		return
	}
	if s.authorized(r) {
		jsonResponse(w, map[string]any{"authenticated": true})
	} else {
		jsonResponse(w, map[string]any{"authenticated": false})
	}
}

func (s *server) changePassword(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		method(w)
		return
	}
	if !s.originOK(r) {
		http.Error(w, "Origin rejected", http.StatusForbidden)
		return
	}
	var req changePasswordRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	if len(req.Password) < 14 || len(req.Password) > 1024 {
		http.Error(w, "Use a new password with at least 14 characters", http.StatusBadRequest)
		return
	}

	// Serialize password changes with logins and session updates.
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.passwordMatches(req.Current) {
		http.Error(w, "Current password is incorrect", http.StatusUnauthorized)
		return
	}

	// Keep the SMB account password aligned with the administrator password.
	// If writing the web credential fails, try to roll the SMB password back.
	smbChanged := false
	if fileExists("/data/tern/smb-initialized") && commandExists("smbpasswd") {
		cmd := exec.Command("smbpasswd", "-s", "tern")
		cmd.Stdin = strings.NewReader(req.Password + "\n" + req.Password + "\n")
		if out, err := cmd.CombinedOutput(); err != nil {
			http.Error(w, "Could not update SMB password: "+string(out), 500)
			return
		}
		smbChanged = true
	}

	newRecord := makeRecord(req.Password)
	if err := writeJSONSecure(authFn, newRecord); err != nil {
		if smbChanged {
			rollback := exec.Command("smbpasswd", "-s", "tern")
			rollback.Stdin = strings.NewReader(req.Current + "\n" + req.Current + "\n")
			_, _ = rollback.CombinedOutput()
		}
		http.Error(w, "Could not save password", 500)
		return
	}
	s.password = newRecord
	_ = os.Remove(passwordFn)
	s.sessions = make(map[string]session)
	http.SetCookie(w, &http.Cookie{Name: "tern_session", Value: "", Path: "/", HttpOnly: true, Secure: true, SameSite: http.SameSiteStrictMode, MaxAge: -1})
	jsonResponse(w, map[string]any{"ok": true})
}

func (s *server) authorized(r *http.Request) bool {
	key := strings.TrimSpace(r.Header.Get("Authorization"))
	if strings.HasPrefix(strings.ToLower(key), "bearer ") {
		key = strings.TrimSpace(key[7:])
	} else {
		key = ""
	}
	if key == "" {
		if c, err := r.Cookie("tern_session"); err == nil {
			key = c.Value
		}
	}
	if key == "" {
		return false
	}
	s.mu.RLock()
	v, ok := s.sessions[key]
	s.mu.RUnlock()
	return ok && time.Now().Before(v.expires)
}

func (s *server) protect(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !s.authorized(r) {
			http.Error(w, "Authentication required", http.StatusUnauthorized)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead && !s.originOK(r) {
			http.Error(w, "Origin rejected", http.StatusForbidden)
			return
		}
		next(w, r)
	}
}

func (s *server) originOK(r *http.Request) bool {
	o := strings.TrimSpace(r.Header.Get("Origin"))
	if o == "" {
		return true
	}
	u, err := urlParse(o)
	if err != nil {
		return false
	}
	return u == r.Host || isAllowedBrowserOrigin(o)
}

func urlParse(raw string) (string, error) {
	if !strings.HasPrefix(raw, "https://") {
		return "", errors.New("https origin required")
	}
	x := strings.TrimPrefix(raw, "https://")
	if strings.ContainsAny(x, "/?#") {
		return "", errors.New("origin must not contain path")
	}
	return x, nil
}

func (s *server) health(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		method(w)
		return
	}
	jsonResponse(w, map[string]any{"ok": true, "name": "TernOS", "version": "0.2.0", "nas_id": s.nasID})
}

func (s *server) status(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		method(w)
		return
	}
	mem := readMemInfo()
	var fs syscall.Statfs_t
	_ = syscall.Statfs(shareRoot, &fs)
	free := int64(fs.Bavail) * int64(fs.Bsize)
	apps := dockerContainers()
	vms := listVMs()
	host, _ := os.Hostname()
	jsonResponse(w, map[string]any{"hostname": host, "go_version": runtime.Version(), "uptime_seconds": int64(time.Since(s.started).Seconds()), "memory": mem, "storage": map[string]int64{"free_bytes": free, "total_bytes": int64(fs.Blocks) * int64(fs.Bsize)}, "containers": len(apps), "vms": len(vms), "kvm": fileExists("/dev/kvm"), "persistent_data": isMountedAt("/data")})
}

func readMemInfo() map[string]uint64 {
	b, _ := os.ReadFile("/proc/meminfo")
	out := map[string]uint64{}
	for _, line := range strings.Split(string(b), "\n") {
		f := strings.Fields(line)
		if len(f) >= 2 {
			if n, err := strconv.ParseUint(f[1], 10, 64); err == nil {
				out[strings.TrimSuffix(f[0], ":")] = n * 1024
			}
		}
	}
	return out
}

func isMountedAt(path string) bool {
	b, err := os.ReadFile("/proc/mounts")
	if err != nil {
		return false
	}
	for _, line := range strings.Split(string(b), "\n") {
		f := strings.Fields(line)
		if len(f) > 1 && strings.ReplaceAll(f[1], "\\040", " ") == path {
			return true
		}
	}
	return false
}

func cleanSharePath(input string) (string, error) {
	clean := filepath.Clean("/" + strings.TrimSpace(input))
	if clean == "/" {
		return shareRoot, nil
	}
	for _, part := range strings.Split(strings.TrimPrefix(clean, "/"), string(os.PathSeparator)) {
		if part == ".." || part == "." {
			return "", errors.New("invalid path")
		}
	}
	target := filepath.Join(shareRoot, strings.TrimPrefix(clean, "/"))
	base, err := filepath.EvalSymlinks(shareRoot)
	if err != nil {
		return "", err
	}
	check := target
	if _, err := os.Lstat(check); err != nil {
		check = filepath.Dir(check)
	}
	real, err := filepath.EvalSymlinks(check)
	if err != nil {
		return "", err
	}
	if real != base && !strings.HasPrefix(real, base+string(os.PathSeparator)) {
		return "", errors.New("path escapes share root")
	}
	return target, nil
}

func (s *server) filesList(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		method(w)
		return
	}
	p, err := cleanSharePath(r.URL.Query().Get("path"))
	if err != nil {
		http.Error(w, "Invalid path", 400)
		return
	}
	entries, err := os.ReadDir(p)
	if err != nil {
		http.Error(w, err.Error(), 400)
		return
	}
	items := make([]fileItem, 0, len(entries))
	for _, e := range entries {
		info, err := e.Info()
		if err != nil {
			continue
		}
		items = append(items, fileItem{Name: e.Name(), IsDir: e.IsDir(), Size: info.Size(), Modified: info.ModTime().Format(time.RFC3339)})
	}
	jsonResponse(w, map[string]any{"path": strings.TrimPrefix(strings.TrimPrefix(p, shareRoot), string(os.PathSeparator)), "items": items})
}

func (s *server) filesUpload(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		method(w)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, (4<<30)+(64<<20))
	if err := r.ParseMultipartForm(64 << 20); err != nil {
		http.Error(w, "Upload too large or malformed", 400)
		return
	}
	dir, err := cleanSharePath(r.URL.Query().Get("path"))
	if err != nil {
		http.Error(w, "Invalid destination", 400)
		return
	}
	f, h, err := r.FormFile("file")
	if err != nil {
		http.Error(w, "Missing file", 400)
		return
	}
	defer f.Close()
	if h.Size > 4<<30 {
		http.Error(w, "File exceeds 4 GiB upload limit", 413)
		return
	}
	name := filepath.Base(h.Filename)
	if name == "." || name == string(os.PathSeparator) || strings.ContainsAny(name, "\x00\r\n") {
		http.Error(w, "Invalid filename", 400)
		return
	}
	dst, err := cleanSharePath(filepath.Join(strings.TrimPrefix(dir, shareRoot), name))
	if err != nil {
		http.Error(w, "Invalid destination", 400)
		return
	}
	_ = dir
	out, err := os.OpenFile(dst, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0640)
	if err != nil {
		http.Error(w, err.Error(), 400)
		return
	}
	defer out.Close()
	if _, err := io.Copy(out, io.LimitReader(f, 4<<30)); err != nil {
		http.Error(w, "Upload failed", 500)
		return
	}
	jsonResponse(w, map[string]any{"ok": true, "name": name})
}

func (s *server) filesImportURL(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		method(w)
		return
	}
	var req urlImportRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	if strings.TrimSpace(req.URL) == "" {
		http.Error(w, "A download URL is required", 400)
		return
	}
	dir, err := cleanSharePath(r.URL.Query().Get("path"))
	if err != nil {
		http.Error(w, "Invalid destination", 400)
		return
	}
	name := safeDownloadName(req.Name, req.URL)
	if name == "" {
		http.Error(w, "Could not determine a safe filename", 400)
		return
	}
	relativeDir := strings.TrimPrefix(strings.TrimPrefix(dir, shareRoot), string(os.PathSeparator))
	dst, err := cleanSharePath(filepath.Join(relativeDir, name))
	if err != nil {
		http.Error(w, "Invalid destination", 400)
		return
	}
	if err := os.MkdirAll(filepath.Dir(dst), 0750); err != nil {
		http.Error(w, "Destination is unavailable", 500)
		return
	}
	size, err := downloadPublicURL(req.URL, dst, 4<<30)
	if err != nil {
		http.Error(w, "Download failed: "+err.Error(), 400)
		return
	}
	jsonResponse(w, map[string]any{"ok": true, "name": name, "size": size})
}

func (s *server) filesDownload(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		method(w)
		return
	}
	p, err := cleanSharePath(r.URL.Query().Get("path"))
	if err != nil {
		http.Error(w, "Invalid path", 400)
		return
	}
	info, err := os.Stat(p)
	if err != nil || !info.Mode().IsRegular() {
		http.Error(w, "File not found", 404)
		return
	}
	http.ServeFile(w, r, p)
}

func (s *server) filesDelete(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		method(w)
		return
	}
	var req struct {
		Path string `json:"path"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if strings.TrimSpace(req.Path) == "" || filepath.Clean("/"+req.Path) == "/" {
		http.Error(w, "Refusing to delete share root", 400)
		return
	}
	p, err := cleanSharePath(req.Path)
	if err != nil {
		http.Error(w, "Invalid path", 400)
		return
	}
	if p == shareRoot {
		http.Error(w, "Refusing to delete share root", 400)
		return
	}
	if err := os.RemoveAll(p); err != nil {
		http.Error(w, err.Error(), 400)
		return
	}
	jsonResponse(w, map[string]any{"ok": true})
}

func (s *server) filesMkdir(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		method(w)
		return
	}
	var req struct {
		Path string `json:"path"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	p, err := cleanSharePath(req.Path)
	if err != nil {
		http.Error(w, "Invalid path", 400)
		return
	}
	if err := os.MkdirAll(p, 0750); err != nil {
		http.Error(w, err.Error(), 400)
		return
	}
	jsonResponse(w, map[string]any{"ok": true})
}

func dockerClient() *http.Client {
	return &http.Client{Timeout: 20 * time.Second, Transport: &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{Timeout: 3 * time.Second}).DialContext(ctx, "unix", "/var/run/docker.sock")
	}}}
}
func dockerContainers() []dockerContainer {
	resp, err := dockerClient().Get("http://docker/containers/json?all=1")
	if err != nil {
		return []dockerContainer{}
	}
	defer resp.Body.Close()
	var c []dockerContainer
	if resp.StatusCode == 200 {
		_ = json.NewDecoder(resp.Body).Decode(&c)
	}
	if c == nil {
		c = []dockerContainer{}
	}
	return c
}
func (s *server) apps(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		method(w)
		return
	}
	jsonResponse(w, map[string]any{"containers": dockerContainers(), "docker_available": commandExists("docker")})
}

var safeName = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,47}$`)

func validName(s string) bool { return safeName.MatchString(s) }
func (s *server) appsUp(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		method(w)
		return
	}
	var req composeRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	if !validName(req.Name) || len(req.Compose) < 1 || len(req.Compose) > 512*1024 {
		http.Error(w, "Invalid application name or Compose document", 400)
		return
	}
	dir := filepath.Join(appRoot, req.Name)
	if err := os.MkdirAll(dir, 0750); err != nil {
		http.Error(w, "Cannot create application directory", 500)
		return
	}
	fn := filepath.Join(dir, "compose.yaml")
	if err := os.WriteFile(fn, []byte(req.Compose), 0640); err != nil {
		http.Error(w, "Cannot save Compose document", 500)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, "docker-compose", "-f", fn, "-p", req.Name, "up", "-d")
	cmd.Dir = dir
	output, err := cmd.CombinedOutput()
	if err != nil {
		http.Error(w, string(output), 500)
		return
	}
	jsonResponse(w, map[string]any{"ok": true, "output": string(output)})
}
func (s *server) appsDown(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		method(w)
		return
	}
	var req nameRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	if !validName(req.Name) {
		http.Error(w, "Invalid application name", 400)
		return
	}
	fn := filepath.Join(appRoot, req.Name, "compose.yaml")
	if !fileExists(fn) {
		http.Error(w, "Compose stack not found", 404)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 4*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, "docker-compose", "-f", fn, "-p", req.Name, "down")
	out, err := cmd.CombinedOutput()
	if err != nil {
		http.Error(w, string(out), 500)
		return
	}
	jsonResponse(w, map[string]any{"ok": true, "output": string(out)})
}
func (s *server) dockerPull(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		method(w)
		return
	}
	var req pullRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	if len(req.Image) > 255 || !regexp.MustCompile(`^[a-zA-Z0-9._:/@-]+$`).MatchString(req.Image) {
		http.Error(w, "Invalid OCI image reference", 400)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, "docker", "pull", req.Image)
	output, err := cmd.CombinedOutput()
	if err != nil {
		http.Error(w, string(output), 500)
		return
	}
	jsonResponse(w, map[string]any{"ok": true, "output": string(output)})
}
func (s *server) registrySearch(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		method(w)
		return
	}
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	if q == "" || len(q) > 100 {
		http.Error(w, "Enter a search term", 400)
		return
	}
	registryURL := url.URL{Scheme: "https", Host: "hub.docker.com", Path: "/v2/search/repositories/"}
	query := registryURL.Query()
	query.Set("query", q)
	query.Set("page_size", "20")
	registryURL.RawQuery = query.Encode()
	req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, registryURL.String(), nil)
	if err != nil {
		http.Error(w, "Search unavailable", 502)
		return
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		http.Error(w, "Docker Hub unavailable", 502)
		return
	}
	defer resp.Body.Close()
	w.Header().Set("Content-Type", "application/json")
	if resp.StatusCode != 200 {
		http.Error(w, "Registry search failed", 502)
		return
	}
	_, _ = io.Copy(w, io.LimitReader(resp.Body, 2<<20))
}
func (s *server) isos(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		method(w)
		return
	}
	entries, err := os.ReadDir(isoRoot)
	if err != nil {
		http.Error(w, "ISO directory is unavailable", 500)
		return
	}
	items := make([]fileItem, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() || !strings.EqualFold(filepath.Ext(entry.Name()), ".iso") {
			continue
		}
		info, err := entry.Info()
		if err == nil {
			items = append(items, fileItem{Name: entry.Name(), Size: info.Size(), Modified: info.ModTime().Format(time.RFC3339)})
		}
	}
	jsonResponse(w, map[string]any{"items": items})
}

func (s *server) isoUpload(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		method(w)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, (8<<30)+(64<<20))
	if err := r.ParseMultipartForm(64 << 20); err != nil {
		http.Error(w, "ISO upload too large or malformed (maximum 8 GiB)", 400)
		return
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		http.Error(w, "Missing ISO file", 400)
		return
	}
	defer file.Close()
	name := filepath.Base(header.Filename)
	if name == "." || name == string(os.PathSeparator) || strings.ContainsAny(name, "\x00\r\n") || !strings.EqualFold(filepath.Ext(name), ".iso") {
		http.Error(w, "Choose a file with the .iso extension", 400)
		return
	}
	if header.Size <= 0 || header.Size > 8<<30 {
		http.Error(w, "ISO must be between 1 byte and 8 GiB", 413)
		return
	}
	if err := os.MkdirAll(isoRoot, 0750); err != nil {
		http.Error(w, "ISO directory is unavailable", 500)
		return
	}
	dst := filepath.Join(isoRoot, name)
	out, err := os.OpenFile(dst, os.O_CREATE|os.O_EXCL|os.O_WRONLY|syscall.O_NOFOLLOW, 0640)
	if err != nil {
		http.Error(w, "Cannot create ISO file (a file with that name may already exist)", 409)
		return
	}
	if _, err := io.Copy(out, io.LimitReader(file, 8<<30)); err != nil {
		_ = out.Close()
		_ = os.Remove(dst)
		http.Error(w, "ISO upload failed", 500)
		return
	}
	if err := out.Close(); err != nil {
		_ = os.Remove(dst)
		http.Error(w, "Could not finish saving ISO", 500)
		return
	}
	jsonResponse(w, map[string]any{"ok": true, "name": name, "size": header.Size})
}

func (s *server) isoImportURL(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		method(w)
		return
	}
	var req urlImportRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	if strings.TrimSpace(req.URL) == "" {
		http.Error(w, "A download URL is required", 400)
		return
	}
	name := safeDownloadName(req.Name, req.URL)
	if name == "" || !strings.EqualFold(filepath.Ext(name), ".iso") {
		http.Error(w, "The downloaded file must have an .iso filename", 400)
		return
	}
	if err := os.MkdirAll(isoRoot, 0750); err != nil {
		http.Error(w, "ISO directory is unavailable", 500)
		return
	}
	dst := filepath.Join(isoRoot, name)
	size, err := downloadPublicURL(req.URL, dst, 8<<30)
	if err != nil {
		http.Error(w, "ISO download failed: "+err.Error(), 400)
		return
	}
	jsonResponse(w, map[string]any{"ok": true, "name": name, "size": size})
}

func (s *server) vms(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		method(w)
		return
	}
	jsonResponse(w, map[string]any{"vms": listVMs(), "kvm": fileExists("/dev/kvm"), "qemu_available": commandExists("qemu-system-x86_64")})
}
func listVMs() []map[string]any {
	entries, err := os.ReadDir(vmRoot)
	if err != nil {
		return []map[string]any{}
	}
	out := make([]map[string]any, 0, len(entries))
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		fn := filepath.Join(vmRoot, e.Name(), "vm.json")
		b, err := os.ReadFile(fn)
		if err != nil {
			continue
		}
		var v map[string]any
		if json.Unmarshal(b, &v) != nil {
			continue
		}
		v["id"] = e.Name()
		v["running"] = vmRunning(e.Name())
		out = append(out, v)
	}
	return out
}
func vmRunning(id string) bool {
	b, err := os.ReadFile(filepath.Join(vmRoot, id, "qemu.pid"))
	if err != nil {
		return false
	}
	pid, err := strconv.Atoi(strings.TrimSpace(string(b)))
	if err != nil || pid < 2 {
		return false
	}
	cmd, err := os.ReadFile(fmt.Sprintf("/proc/%d/cmdline", pid))
	if err != nil {
		return false
	}
	return strings.Contains(string(cmd), "qemu-system-x86_64") && strings.Contains(string(cmd), id)
}
func (s *server) vmCreate(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		method(w)
		return
	}
	var req vmCreateRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	if !validName(req.Name) || req.MemoryMB < 256 || req.MemoryMB > 65536 || req.CPUs < 1 || req.CPUs > 32 || req.DiskGB < 1 || req.DiskGB > 4096 {
		http.Error(w, "Invalid VM settings", 400)
		return
	}
	id := strings.ToLower(req.Name)
	dir := filepath.Join(vmRoot, id)
	if _, err := os.Stat(dir); err == nil {
		http.Error(w, "A VM with that name already exists", 409)
		return
	}
	if err := os.MkdirAll(dir, 0750); err != nil {
		http.Error(w, "Cannot create VM directory", 500)
		return
	}
	img := filepath.Join(dir, "disk.qcow2")
	cmd := exec.Command("qemu-img", "create", "-f", "qcow2", img, fmt.Sprintf("%dG", req.DiskGB))
	if out, err := cmd.CombinedOutput(); err != nil {
		_ = os.RemoveAll(dir)
		http.Error(w, string(out), 500)
		return
	}
	cfg := map[string]any{"name": req.Name, "memory_mb": req.MemoryMB, "cpus": req.CPUs, "disk_gb": req.DiskGB, "iso": strings.TrimSpace(req.ISO), "created": time.Now().Format(time.RFC3339)}
	if err := writeJSONSecure(filepath.Join(dir, "vm.json"), cfg); err != nil {
		http.Error(w, "Cannot save VM config", 500)
		return
	}
	jsonResponse(w, map[string]any{"ok": true, "id": id})
}
func (s *server) vmStart(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		method(w)
		return
	}
	var req vmActionRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	if !validName(req.ID) {
		http.Error(w, "Invalid VM id", 400)
		return
	}
	dir := filepath.Join(vmRoot, req.ID)
	b, err := os.ReadFile(filepath.Join(dir, "vm.json"))
	if err != nil {
		http.Error(w, "VM not found", 404)
		return
	}
	var cfg struct {
		Name   string `json:"name"`
		Memory int    `json:"memory_mb"`
		CPUs   int    `json:"cpus"`
		ISO    string `json:"iso"`
	}
	if json.Unmarshal(b, &cfg) != nil {
		http.Error(w, "Invalid VM configuration", 500)
		return
	}
	if vmRunning(req.ID) {
		jsonResponse(w, map[string]any{"ok": true, "already_running": true})
		return
	}
	if !commandExists("qemu-system-x86_64") {
		http.Error(w, "QEMU is not installed", 503)
		return
	}
	pidfile := filepath.Join(dir, "qemu.pid")
	args := []string{"-name", req.ID, "-machine", "q35", "-m", strconv.Itoa(cfg.Memory), "-smp", strconv.Itoa(cfg.CPUs), "-drive", "file=" + filepath.Join(dir, "disk.qcow2") + ",if=virtio,format=qcow2", "-device", "virtio-net-pci,netdev=net0", "-netdev", "user,id=net0", "-display", "none", "-monitor", "none", "-serial", "file:" + filepath.Join(dir, "serial.log"), "-daemonize", "-pidfile", pidfile, "-no-reboot"}
	if fileExists("/dev/kvm") {
		args = append(args, "-enable-kvm")
	} else {
		args = append(args, "-accel", "tcg,thread=multi")
	}
	if cfg.ISO != "" {
		iso, err := safeISO(cfg.ISO)
		if err != nil {
			http.Error(w, "ISO must be inside /data/isos", 400)
			return
		}
		args = append(args, "-cdrom", iso, "-boot", "order=d")
	}
	cmd := exec.Command("qemu-system-x86_64", args...)
	if out, err := cmd.CombinedOutput(); err != nil {
		http.Error(w, string(out)+" "+err.Error(), 500)
		return
	}
	jsonResponse(w, map[string]any{"ok": true, "pid_file": pidfile})
}
func safeISO(input string) (string, error) {
	if input == "" {
		return "", nil
	}
	root := "/data/isos"
	p := filepath.Join(root, filepath.Clean("/" + input)[1:])
	real, err := filepath.EvalSymlinks(p)
	if err != nil {
		return "", err
	}
	base, err := filepath.EvalSymlinks(root)
	if err != nil {
		return "", err
	}
	if !strings.HasPrefix(real, base+string(os.PathSeparator)) {
		return "", errors.New("outside ISO directory")
	}
	return real, nil
}
func (s *server) vmStop(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		method(w)
		return
	}
	var req vmActionRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	if !validName(req.ID) {
		http.Error(w, "Invalid VM id", 400)
		return
	}
	b, err := os.ReadFile(filepath.Join(vmRoot, req.ID, "qemu.pid"))
	if err != nil {
		http.Error(w, "VM is not running", 404)
		return
	}
	pid, err := strconv.Atoi(strings.TrimSpace(string(b)))
	if err != nil || pid < 2 {
		http.Error(w, "Invalid VM pid", 500)
		return
	}
	if !vmRunning(req.ID) {
		http.Error(w, "VM is not running", 404)
		return
	}
	p, err := os.FindProcess(pid)
	if err != nil {
		http.Error(w, "Process not found", 404)
		return
	}
	if err := p.Signal(syscall.SIGTERM); err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	jsonResponse(w, map[string]any{"ok": true})
}

var serviceScripts = map[string]string{"docker": "/etc/init.d/S60dockerd", "smb": "/etc/init.d/S85smb", "ssh": "/etc/init.d/S50sshd"}

func (s *server) power(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		method(w)
		return
	}
	var req powerRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	var command string
	switch req.Action {
	case "reboot":
		command = "reboot"
	case "poweroff":
		command = "poweroff"
	default:
		http.Error(w, "Action must be reboot or poweroff", 400)
		return
	}
	path, err := exec.LookPath(command)
	if err != nil {
		http.Error(w, "Power command is unavailable", 503)
		return
	}
	cmd := exec.Command(path)
	if err := cmd.Start(); err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	go func() { _ = cmd.Wait() }()
	jsonResponse(w, map[string]any{"ok": true, "action": req.Action})
}

func (s *server) services(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		states := map[string]bool{}
		for name := range serviceScripts {
			states[name] = serviceRunning(name)
		}
		jsonResponse(w, map[string]any{"services": states})
		return
	}
	if r.Method != http.MethodPost {
		method(w)
		return
	}
	var req serviceRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	script, ok := serviceScripts[req.Service]
	if !ok {
		http.Error(w, "Unknown service", 400)
		return
	}
	action := "stop"
	if req.Enabled {
		action = "start"
	}
	if !fileExists(script) {
		http.Error(w, "Service script is not installed", 404)
		return
	}
	if req.Service == "docker" || req.Service == "ssh" {
		marker := filepath.Join(dataRoot, "enable-"+req.Service)
		if req.Enabled {
			if err := os.WriteFile(marker, []byte("enabled\n"), 0600); err != nil {
				http.Error(w, "Could not save service preference", 500)
				return
			}
		} else {
			_ = os.Remove(marker)
		}
	}
	if req.Service == "smb" {
		marker := filepath.Join(dataRoot, "disable-smb")
		if req.Enabled {
			_ = os.Remove(marker)
		} else if err := os.WriteFile(marker, []byte("disabled\n"), 0600); err != nil {
			http.Error(w, "Could not save SMB preference", 500)
			return
		}
	}
	cmd := exec.Command(script, action)
	if out, err := cmd.CombinedOutput(); err != nil {
		http.Error(w, string(out)+err.Error(), 500)
		return
	}
	jsonResponse(w, map[string]any{"ok": true, "enabled": req.Enabled})
}
func serviceRunning(name string) bool {
	procs := map[string]string{"docker": "dockerd", "smb": "smbd", "ssh": "sshd"}
	c, ok := procs[name]
	if !ok {
		return false
	}
	return exec.Command("pidof", c).Run() == nil
}
func (s *server) ultraLowPower(w http.ResponseWriter, r *http.Request) {
	modeFile := filepath.Join(dataRoot, "ultra-low-power")
	if r.Method == http.MethodGet {
		jsonResponse(w, map[string]any{"enabled": fileExists(modeFile)})
		return
	}
	if r.Method != http.MethodPost {
		method(w)
		return
	}
	var req powerRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	if req.Action != "enter" && req.Action != "exit" {
		http.Error(w, "Action must be enter or exit", http.StatusBadRequest)
		return
	}
	if !fileExists(ultraLowPowerScript) {
		http.Error(w, "Ultra-low-power controller is not installed", http.StatusServiceUnavailable)
		return
	}
	cmd := exec.Command(ultraLowPowerScript, req.Action)
	output, err := cmd.CombinedOutput()
	if err != nil {
		http.Error(w, strings.TrimSpace(string(output))+" "+err.Error(), http.StatusConflict)
		return
	}
	jsonResponse(w, map[string]any{"ok": true, "enabled": fileExists(modeFile), "message": strings.TrimSpace(string(output))})
}

func (s *server) logs(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		method(w)
		return
	}
	b, err := os.ReadFile("/var/log/tern/agent.log")
	if err != nil {
		http.Error(w, "No agent log yet", 404)
		return
	}
	if len(b) > 128*1024 {
		b = b[len(b)-128*1024:]
	}
	jsonResponse(w, map[string]any{"log": string(b)})
}

func safeDownloadName(name, rawURL string) string {
	name = strings.TrimSpace(name)
	if name == "" {
		u, err := url.Parse(rawURL)
		if err != nil {
			return ""
		}
		name = filepath.Base(u.Path)
	}
	name = filepath.Base(strings.ReplaceAll(name, "\\", "/"))
	if name == "." || name == "/" || name == "" || strings.ContainsAny(name, "\x00\r\n") {
		return ""
	}
	if len(name) > 180 {
		return ""
	}
	return name
}

// downloadPublicURL streams only from public HTTP(S) hosts. Redirects are resolved and
// validated independently; private, loopback and link-local addresses are never contacted.
func downloadPublicURL(rawURL, destination string, maxBytes int64) (int64, error) {
	current := strings.TrimSpace(rawURL)
	for redirect := 0; redirect <= 5; redirect++ {
		u, err := url.Parse(current)
		if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Hostname() == "" || u.User != nil {
			return 0, fmt.Errorf("only public HTTP or HTTPS download URLs are accepted")
		}
		port := u.Port()
		if port == "" {
			if u.Scheme == "https" {
				port = "443"
			} else {
				port = "80"
			}
		}
		ips, err := net.LookupIP(u.Hostname())
		if err != nil {
			return 0, fmt.Errorf("could not resolve download host")
		}
		public := make([]net.IP, 0, len(ips))
		for _, ip := range ips {
			if ip != nil && ip.IsGlobalUnicast() && !ip.IsPrivate() && !ip.IsLoopback() && !ip.IsLinkLocalUnicast() && !ip.IsLinkLocalMulticast() && !ip.IsMulticast() && !ip.IsUnspecified() {
				public = append(public, ip)
			}
		}
		if len(public) == 0 {
			return 0, fmt.Errorf("download host does not resolve to a public IP address")
		}
		var lastDialErr error
		transport := &http.Transport{
			Proxy:           nil,
			TLSClientConfig: &tls.Config{MinVersion: tls.VersionTLS12},
			DialContext: func(ctx context.Context, network, _ string) (net.Conn, error) {
				d := net.Dialer{Timeout: 15 * time.Second, KeepAlive: 30 * time.Second}
				for _, ip := range public {
					conn, dialErr := d.DialContext(ctx, network, net.JoinHostPort(ip.String(), port))
					if dialErr == nil {
						return conn, nil
					}
					lastDialErr = dialErr
				}
				return nil, lastDialErr
			},
		}
		client := &http.Client{Transport: transport, Timeout: 30 * time.Minute, CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }}
		req, err := http.NewRequest(http.MethodGet, u.String(), nil)
		if err != nil {
			transport.CloseIdleConnections()
			return 0, fmt.Errorf("invalid download request")
		}
		req.Header.Set("User-Agent", "TernOS/0.2 ISO and file importer")
		resp, err := client.Do(req)
		if err != nil {
			transport.CloseIdleConnections()
			return 0, fmt.Errorf("could not reach download server: %w", err)
		}
		if resp.StatusCode >= 300 && resp.StatusCode < 400 {
			location := resp.Header.Get("Location")
			resp.Body.Close()
			transport.CloseIdleConnections()
			if location == "" || redirect == 5 {
				return 0, fmt.Errorf("too many or invalid redirects")
			}
			next, err := u.Parse(location)
			if err != nil {
				return 0, fmt.Errorf("invalid redirect URL")
			}
			current = next.String()
			continue
		}
		if resp.StatusCode != http.StatusOK {
			resp.Body.Close()
			transport.CloseIdleConnections()
			return 0, fmt.Errorf("download server returned HTTP %d", resp.StatusCode)
		}
		if resp.ContentLength > maxBytes {
			resp.Body.Close()
			transport.CloseIdleConnections()
			return 0, fmt.Errorf("file exceeds the configured size limit")
		}
		out, err := os.OpenFile(destination, os.O_CREATE|os.O_EXCL|os.O_WRONLY|syscall.O_NOFOLLOW, 0640)
		if err != nil {
			resp.Body.Close()
			transport.CloseIdleConnections()
			return 0, fmt.Errorf("a file with that name already exists or the destination is unavailable")
		}
		written, copyErr := io.Copy(out, io.LimitReader(resp.Body, maxBytes+1))
		closeErr := out.Close()
		resp.Body.Close()
		transport.CloseIdleConnections()
		if copyErr != nil || closeErr != nil || written <= 0 || written > maxBytes {
			_ = os.Remove(destination)
			if written > maxBytes {
				return 0, fmt.Errorf("file exceeds the configured size limit")
			}
			return 0, fmt.Errorf("download did not complete")
		}
		return written, nil
	}
	return 0, fmt.Errorf("too many redirects")
}

func safeISOFile(path string) bool   { return strings.HasSuffix(strings.ToLower(path), ".iso") }
func commandExists(name string) bool { _, err := exec.LookPath(name); return err == nil }
func fileExists(path string) bool    { _, err := os.Stat(path); return err == nil }
func decodeJSON(w http.ResponseWriter, r *http.Request, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 2<<20)
	defer r.Body.Close()
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		http.Error(w, "Invalid JSON request", 400)
		return false
	}
	return true
}
func jsonResponse(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_ = json.NewEncoder(w).Encode(v)
}
func method(w http.ResponseWriter) { http.Error(w, "Method not allowed", http.StatusMethodNotAllowed) }
