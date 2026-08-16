const express = require("express");
const router = express.Router();
const authController = require("./auth.controller");
const { authenticate, authorizeSuperAdmin } = require("../../middleware/auth");
const { generateInvite, getInvites } = require("./invite.service");
const { validateInvite } = require("./invite.service");
const {
  checkAccountLockout,
} = require("../../middleware/security/activityMonitor");
const pool = require("../../config/db");

// ─── PUBLIC ROUTES ────────────────────────────────────────────────────────────

// User register
router.post("/register", authController.register);

// Admin register with invite code
router.post("/register-admin", async (req, res) => {
  try {
    const { email, username, password, inviteCode } = req.body;

    if (!email || !username || !password || !inviteCode) {
      return res.status(400).json({
        status: "error",
        message: "Email, username, password and invite code are required",
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        status: "error",
        message: "Password must be at least 8 characters",
      });
    }

    const authService = require("./auth.service");
    const user = await authService.registerAdmin({
      email,
      username,
      password,
      inviteCode,
    });

    return res.status(201).json({
      status: "success",
      message: "Admin account created successfully. You can now login.",
      data: user,
    });
  } catch (err) {
    if (err.message === "Invalid or expired invite code") {
      return res.status(400).json({ status: "error", message: err.message });
    }
    if (err.message === "Email or username already taken") {
      return res.status(409).json({ status: "error", message: err.message });
    }
    console.error("Admin register error:", err);
    return res
      .status(500)
      .json({ status: "error", message: "Something went wrong" });
  }
});

// Login
router.post("/login", checkAccountLockout, authController.login);

// Refresh token
router.post("/refresh", authController.refresh);

// Logout
router.post("/logout", authController.logout);

// Verify OTP
router.post("/verify-otp", authController.verifyOTPHandler);

// Resend OTP
router.post("/resend-otp", authController.resendOTP);

// ─── PROTECTED ROUTES ─────────────────────────────────────────────────────────

// Super admin generates invite code
router.post("/invite", authenticate, authorizeSuperAdmin, async (req, res) => {
  try {
    const invite = await generateInvite(req.user.userId);
    return res.status(201).json({
      status: "success",
      message: "Invite code generated. Valid for 48 hours.",
      data: invite,
    });
  } catch (err) {
    console.error("Generate invite error:", err);
    return res
      .status(500)
      .json({ status: "error", message: "Could not generate invite" });
  }
});

// Super admin views all invites
router.get("/invites", authenticate, authorizeSuperAdmin, async (req, res) => {
  try {
    const invites = await getInvites();
    return res.status(200).json({ status: "success", data: invites });
  } catch (err) {
    return res
      .status(500)
      .json({ status: "error", message: "Could not retrieve invites" });
  }
});

// Validate invite code — used by frontend before showing register form
router.post("/invite/validate", async (req, res) => {
  try {
    const { code } = req.body;
    if (!code)
      return res
        .status(400)
        .json({ status: "error", message: "Code required" });
    const invite = await validateInvite(code);
    return res
      .status(200)
      .json({ status: "success", message: "Valid invite code", data: invite });
  } catch (err) {
    return res.status(400).json({ status: "error", message: err.message });
  }
});

module.exports = router;
