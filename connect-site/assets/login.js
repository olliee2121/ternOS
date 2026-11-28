import { login, register, verifyEmail, getMemberState } from "/js/wix/member-store.js";
import { safeReturnTo } from "/assets/common.js";

const $ = (id) => document.getElementById(id);
const loginForm = $("loginForm"), registerForm = $("registerForm"), verifyForm = $("verifyForm");
const message = $("authMessage");
const returnTo = safeReturnTo(new URLSearchParams(location.search).get("returnTo"));

function show(form) {
  [loginForm, registerForm, verifyForm].forEach((item) => item.classList.toggle("hidden", item !== form));
  message.textContent = "";
  $("showLogin").classList.toggle("active", form === loginForm);
  $("showRegister").classList.toggle("active", form === registerForm);
}
function showMessage(text, kind = "") {
  message.textContent = text;
  message.className = `form-message ${kind}`;
}
async function submit(form, action) {
  const button = form.querySelector("button[type=submit],button:not([type])");
  button.disabled = true;
  showMessage("Working…");
  try {
    const result = await action(new FormData(form));
    if (result.state === "SUCCESS") {
      const state = getMemberState();
      if (state.loggedIn) location.assign(returnTo);
      else showMessage("Signed in. Opening your devices…", "success");
    } else if (result.state === "EMAIL_VERIFICATION_REQUIRED") {
      show(verifyForm); showMessage("Check your email for the verification code.");
    } else if (result.state === "OWNER_APPROVAL_REQUIRED") {
      showMessage("Your account is waiting for approval by the site owner.", "success");
    } else {
      showMessage(result.error || result.errorCode || "Sign-in failed. Check your details.", "error");
    }
  } catch (error) {
    showMessage(error.message || String(error), "error");
  } finally {
    button.disabled = false;
  }
}

$("showLogin").addEventListener("click", () => show(loginForm));
$("showRegister").addEventListener("click", () => show(registerForm));
loginForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submit(loginForm, (data) => login(String(data.get("email")).trim(), String(data.get("password")), { returnTo }));
});
registerForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submit(registerForm, (data) => register(
    String(data.get("email")).trim(), String(data.get("password")),
    { firstName: String(data.get("firstName") || ""), lastName: String(data.get("lastName") || "") },
    { returnTo }
  ));
});
verifyForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submit(verifyForm, (data) => verifyEmail(String(data.get("code")).trim()));
});

if (getMemberState().loggedIn) location.replace(returnTo);
