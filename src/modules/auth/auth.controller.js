const authService = require("./auth.service");
const { verifyOTP, sendOTP } = require("./otp.service");
const pool = require("../../config/db");

const register = async (req, res) => {
  try {
    const { email, username, password } = req.body;

    if (!email || !username || !password) {
      return res.status(400).json({
        status: "error",
        message: "Email, username and password are required",
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        status: "error",
        message: "Password must be at least 8 characters",
      });
    }

    const result = await authService.register({ email, username, password });

    return res.status(201).json({
      status: "success",
      message: result.message,
      data: {
        user: result.user,
        wallet: result.wallet,
      },
    });
  } catch (err) {
    if (err.message === "Email or username already taken") {
      return res.status(409).json({
        status: "error",
        message: err.message,
      });
    }

    console.error("Register error:", err);
    return res.status(500).json({
      status: "error",
      message: "Something went wrong",
    });
  }
};

const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        status: "error",
        message: "Email and password are required",
      });
    }

    const result = await authService.login({ email, password });

    return res.status(200).json({
      status: "success",
      message: "Login successful",
      data: result,
    });
  } catch (err) {
    if (err.message === "Invalid email or password") {
      return res.status(401).json({
        status: "error",
        message: err.message,
      });
    }

    if (err.message === "Please verify your email before logging in") {
      return res.status(403).json({
        status: "error",
        message: err.message,
      });
    }

    console.error("Login error:", err);
    return res.status(500).json({
      status: "error",
      message: "Something went wrong",
    });
  }
};

const refresh = async (req, res) => {
  try {
    const { refreshToken } = req.body;

    const result = await authService.refreshAccessToken(refreshToken);

    return res.status(200).json({
      status: "success",
      message: "Token refreshed",
      data: result,
    });
  } catch (err) {
    return res.status(401).json({
      status: "error",
      message: err.message,
    });
  }
};

const logout = async (req, res) => {
  try {
    const { refreshToken } = req.body;

    await authService.logout(refreshToken);

    return res.status(200).json({
      status: "success",
      message: "Logged out successfully",
    });
  } catch (err) {
    console.error("Logout error:", err);
    return res.status(500).json({
      status: "error",
      message: "Could not logout",
    });
  }
};

const verifyOTPHandler = async (req, res) => {
  try {
    const { email, otp } = req.body;

    if (!email || !otp) {
      return res.status(400).json({
        status: "error",
        message: "Email and OTP are required",
      });
    }

    const userResult = await pool.query(
      "SELECT id FROM users WHERE email = $1",
      [email],
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({
        status: "error",
        message: "User not found",
      });
    }

    await verifyOTP(userResult.rows[0].id, otp);

    return res.status(200).json({
      status: "success",
      message: "Email verified successfully. You can now login.",
    });
  } catch (err) {
    if (err.message === "Invalid or expired OTP") {
      return res.status(400).json({
        status: "error",
        message: err.message,
      });
    }

    console.error("Verify OTP error:", err);
    return res.status(500).json({
      status: "error",
      message: "Could not verify OTP",
    });
  }
};

const resendOTP = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        status: "error",
        message: "Email is required",
      });
    }

    const userResult = await pool.query(
      "SELECT id, username, verified FROM users WHERE email = $1",
      [email],
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({
        status: "error",
        message: "User not found",
      });
    }

    const user = userResult.rows[0];

    if (user.verified) {
      return res.status(400).json({
        status: "error",
        message: "Account already verified",
      });
    }

    await sendOTP(user.id, email, user.username);

    return res.status(200).json({
      status: "success",
      message: "Verification code resent. Please check your email.",
    });
  } catch (err) {
    console.error("Resend OTP error:", err);
    return res.status(500).json({
      status: "error",
      message: "Could not resend OTP",
    });
  }
};

module.exports = {
  register,
  login,
  refresh,
  logout,
  verifyOTPHandler,
  resendOTP,
};
