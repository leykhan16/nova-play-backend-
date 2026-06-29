const authService = require("./auth.service");

const register = async (req, res) => {
  try {
    const { email, username, password } = req.body;

    // Basic validation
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
      message: "Account created successfully",
      data: result,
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

    console.error("Login error:", err);
    return res.status(500).json({
      status: "error",
      message: "Something went wrong",
    });
  }
};

module.exports = { register, login };
