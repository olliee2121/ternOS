package main

import (
	"encoding/hex"
	"testing"
)

func TestPBKDF2SHA256KnownVector(t *testing.T) {
	got := pbkdf2([]byte("password"), []byte("salt"), 1, 32)
	const want = "120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b"
	if hex.EncodeToString(got) != want {
		t.Fatalf("PBKDF2-HMAC-SHA256 mismatch: got %x, want %s", got, want)
	}
}

func TestPBKDF2ProducesIndependentLongOutput(t *testing.T) {
	oneBlock := pbkdf2([]byte("password"), []byte("salt"), 2, 32)
	twoBlocks := pbkdf2([]byte("password"), []byte("salt"), 2, 64)
	if len(twoBlocks) != 64 {
		t.Fatalf("got %d bytes, want 64", len(twoBlocks))
	}
	for i := range oneBlock {
		if twoBlocks[i] != oneBlock[i] {
			t.Fatalf("first block changed at byte %d", i)
		}
	}
	equal := true
	for i := 0; i < 32; i++ {
		if twoBlocks[i] != twoBlocks[i+32] {
			equal = false
			break
		}
	}
	if equal {
		t.Fatal("PBKDF2 repeated its first output block")
	}
}
