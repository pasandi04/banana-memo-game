const API_URL = window.location.origin;

const resetStatus = document.getElementById("reset-status");
const resetForm = document.getElementById("reset-form");
const resetError = document.getElementById("reset-error");
const resetSuccess = document.getElementById("reset-success");
const newPasswordInput = document.getElementById("new-password");
const confirmPasswordInput = document.getElementById("confirm-password");

let resetToken = "";

function setStatus(message, isError = false) {
  if (!resetStatus) return;
  resetStatus.textContent = message;
  resetStatus.classList.toggle("error-text", isError);
}

function getTokenFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return String(params.get("token") || "").trim();
}

async function validateResetToken() {
  resetToken = getTokenFromUrl();

  if (!resetToken) {
    setStatus("Reset link is invalid.", true);
    return;
  }

  try {
    const res = await fetch(`${API_URL}/password-reset/validate?token=${encodeURIComponent(resetToken)}`);
    const data = await res.json();

    if (!res.ok) {
      setStatus(data.error || "Reset link is invalid or expired.", true);
      return;
    }

    setStatus("Enter and confirm your new password.");
    resetForm?.classList.remove("hidden");
  } catch (err) {
    setStatus("Could not validate reset link. Please try again.", true);
  }
}

async function handleResetSubmit(e) {
  e.preventDefault();
  if (!resetError || !newPasswordInput || !confirmPasswordInput) return;

  resetError.textContent = "";
  const newPassword = newPasswordInput.value;
  const confirmPassword = confirmPasswordInput.value;

  if (newPassword.length < 6) {
    resetError.textContent = "Password must be at least 6 characters.";
    return;
  }
  if (newPassword !== confirmPassword) {
    resetError.textContent = "Passwords do not match.";
    return;
  }

  const submitBtn = resetForm?.querySelector("button[type='submit']");
  if (submitBtn) submitBtn.disabled = true;

  try {
    const res = await fetch(`${API_URL}/password-reset/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: resetToken,
        newPassword,
        confirmPassword
      })
    });

    const data = await res.json();
    if (!res.ok) {
      resetError.textContent = data.error || "Failed to reset password.";
      return;
    }

    resetForm?.classList.add("hidden");
    setStatus("Password updated.");
    if (resetSuccess) {
      resetSuccess.textContent = data.message || "Password reset successful. You can now log in.";
      resetSuccess.classList.remove("hidden");
    }
  } catch (err) {
    resetError.textContent = "Network error. Please try again.";
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
}

resetForm?.addEventListener("submit", handleResetSubmit);
validateResetToken();
