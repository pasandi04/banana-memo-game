const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const { Resend } = require("resend");

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // only 1 hour
const RESET_REQUEST_GENERIC_MESSAGE =
  "If an account exists for that email, a password reset link has been sent.";

const passwordResetSchemaFields = {
  passwordResetTokenHash: {
    type: String,
    default: null,
    select: false,
  },
  passwordResetExpiresAt: {
    type: Date,
    default: null,
    select: false,
  },
};

function hashResetToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildPasswordResetEmail({ username, resetLink }) {
  const displayName = username || "player";
  const safeDisplayName = escapeHtml(displayName);
  const safeResetLink = escapeHtml(resetLink);
  const appName = "Banana Memory Game";
  const preheader = "Reset your password. This secure link expires in 1 hour.";

  const subject = `${appName} password reset`;
  const text = `Hi ${displayName},

We received a request to reset your ${appName} password.

Reset your password (valid for 1 hour, single use):
${resetLink}

If you did not request this, you can safely ignore this email.

${appName} Team`;
  const html = `
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${appName} Password Reset</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f7f3fa;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${preheader}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f7f3fa;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#ffffff;border-radius:20px;overflow:hidden;border:1px solid #f0e3f7;box-shadow:0 8px 24px rgba(98,65,122,0.12);">
            <tr>
              <td style="padding:24px 28px;background:linear-gradient(135deg,#ffd1dc 0%,#e6d5f5 100%);">
                <p style="margin:0;font-family:Verdana,Arial,sans-serif;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#7d6b8f;font-weight:700;">Password Reset</p>
                <h1 style="margin:8px 0 0 0;font-family:Verdana,Arial,sans-serif;font-size:28px;line-height:1.2;color:#5a4a6a;">${appName}</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:30px 28px 12px 28px;font-family:Verdana,Arial,sans-serif;color:#5a4a6a;">
                <p style="margin:0 0 14px 0;font-size:16px;line-height:1.6;">Hi ${safeDisplayName},</p>
                <p style="margin:0 0 14px 0;font-size:15px;line-height:1.7;">
                  We received a request to reset your password.
                  Use the button below to continue.
                </p>
                <p style="margin:0 0 18px 0;font-size:14px;line-height:1.7;color:#7d6b8f;">
                  For your security, this link expires in <strong>1 hour</strong> and can be used <strong>only once</strong>.
                </p>
                <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px 0;">
                  <tr>
                    <td style="border-radius:12px;background:#b565a7;">
                      <a href="${safeResetLink}" style="display:inline-block;padding:14px 24px;font-family:Verdana,Arial,sans-serif;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">
                        Reset Password
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 10px 0;font-size:13px;line-height:1.6;color:#7d6b8f;">
                  If the button does not work, copy and paste this link into your browser:
                </p>
                <p style="margin:0 0 20px 0;word-break:break-all;">
                  <a href="${safeResetLink}" style="font-family:Verdana,Arial,sans-serif;font-size:13px;color:#9b4d8f;text-decoration:underline;">${safeResetLink}</a>
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:14px 28px 28px 28px;border-top:1px solid #f0e3f7;font-family:Verdana,Arial,sans-serif;">
                <p style="margin:0 0 8px 0;font-size:13px;line-height:1.6;color:#7d6b8f;">
                  If you did not request this reset, you can safely ignore this email.
                </p>
                <p style="margin:0;font-size:12px;line-height:1.5;color:#9c8aa8;">
                  ${appName} Team
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}

function registerPasswordResetRoutes({
  app,
  User,
  normalizeEmail,
  appBaseUrl,
  resendApiKey,
  resendFromEmail,
  resendFromName,
}) {
  const baseUrl =
    appBaseUrl || `http://localhost:${process.env.PORT || 3000}`;
  const fromEmail = resendFromEmail || process.env.RESEND_FROM_EMAIL;
  const fromName = resendFromName || process.env.RESEND_FROM_NAME || "Banana Memory Game";
  const resendClient = resendApiKey
    ? new Resend(resendApiKey)
    : process.env.RESEND_API_KEY
      ? new Resend(process.env.RESEND_API_KEY)
      : null;

  async function sendPasswordResetEmail({ to, username, resetLink }) {
    if (!resendClient || !fromEmail) {
      console.warn(
        "Resend not configured. Password reset link (dev only):",
        resetLink,
      );
      return;
    }

    const { subject, text, html } = buildPasswordResetEmail({
      username,
      resetLink,
    });

    const { error } = await resendClient.emails.send({
      from: `${fromName} <${fromEmail}>`,
      to: [to],
      subject,
      text,
      html,
    });

    if (error) {
      throw new Error(
        `Resend email failed: ${error.message || JSON.stringify(error)}`,
      );
    }
  }

  app.post("/password-reset/request", async (req, res) => {
    try {
      const email = normalizeEmail(req.body?.email);
      if (!email) {
        return res.status(400).json({ error: "Email is required" });
      }

      const user = await User.findOne({ email });
      if (user) {
        const rawToken = crypto.randomBytes(32).toString("hex");
        const tokenHash = hashResetToken(rawToken);
        const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

        user.passwordResetTokenHash = tokenHash;
        user.passwordResetExpiresAt = expiresAt;
        await user.save();

        const resetLink = `${baseUrl.replace(/\/+$/, "")}/reset-password.html?token=${encodeURIComponent(rawToken)}`;
        try {
          await sendPasswordResetEmail({
            to: user.email,
            username: user.username,
            resetLink,
          });
        } catch (mailError) {
          console.error("Password reset email error:", mailError);
        }
      }

      res.json({ message: RESET_REQUEST_GENERIC_MESSAGE });
    } catch (error) {
      console.error("Password reset request error:", error);
      res
        .status(500)
        .json({ error: "Failed to process password reset request" });
    }
  });

  app.get("/password-reset/validate", async (req, res) => {
    try {
      const token = String(req.query.token || "").trim();
      if (!token) {
        return res.status(400).json({ error: "Reset token is required" });
      }

      const tokenHash = hashResetToken(token);
      const user = await User.findOne({
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { $gt: new Date() },
      });

      if (!user) {
        return res
          .status(400)
          .json({ error: "Reset link is invalid or expired" });
      }

      res.json({ valid: true });
    } catch (error) {
      console.error("Password reset validate error:", error);
      res.status(500).json({ error: "Failed to validate reset token" });
    }
  });

  app.post("/password-reset/confirm", async (req, res) => {
    try {
      const token = String(req.body?.token || "").trim();
      const newPassword = String(req.body?.newPassword || "");
      const confirmPassword = String(req.body?.confirmPassword || "");

      if (!token || !newPassword || !confirmPassword) {
        return res.status(400).json({
          error: "Token, new password, and confirmation are required",
        });
      }
      if (newPassword.length < 6) {
        return res
          .status(400)
          .json({ error: "Password must be at least 6 characters" });
      }
      if (newPassword !== confirmPassword) {
        return res.status(400).json({ error: "Passwords do not match" });
      }

      const tokenHash = hashResetToken(token);
      const hashedPassword = await bcrypt.hash(newPassword, 10);

      const updatedUser = await User.findOneAndUpdate(
        {
          passwordResetTokenHash: tokenHash,
          passwordResetExpiresAt: { $gt: new Date() },
        },
        {
          $set: { password: hashedPassword },
          $unset: {
            passwordResetTokenHash: 1,
            passwordResetExpiresAt: 1,
          },
        },
        { new: false },
      );

      if (!updatedUser) {
        return res
          .status(400)
          .json({ error: "Reset link is invalid or expired" });
      }

      res.json({
        message:
          "Password reset successful. You can now log in with your new password.",
      });
    } catch (error) {
      console.error("Password reset confirm error:", error);
      res.status(500).json({ error: "Failed to reset password" });
    }
  });
}

module.exports = {
  passwordResetSchemaFields,
  registerPasswordResetRoutes,
};
