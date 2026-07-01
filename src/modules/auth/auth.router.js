const express = require("express");
const router = express.Router();
const authController = require("./auth.controller");

router.post("/register", authController.register);
router.post("/login", authController.login);
router.post("/refresh", authController.refresh);
router.post("/logout", authController.logout);
router.post("/verify-otp", authController.verifyOTPHandler);
router.post("/resend-otp", authController.resendOTP);

module.exports = router;
