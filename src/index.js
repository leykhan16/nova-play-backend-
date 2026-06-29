const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
require("dotenv").config();

const pool = require("./config/db");
const authRouter = require("./modules/auth/auth.router");

const app = express();

const walletRouter = require("./modules/wallet/wallet.router");

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use("/api/wallet", walletRouter);

app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT NOW()");
    res.json({
      status: "ok",
      message: "Nova Play API is running",
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res
      .status(500)
      .json({ status: "error", message: "Database connection failed" });
  }
});

app.use("/api/auth", authRouter);

const { authenticate } = require("./middleware/auth");

app.get("/api/protected", authenticate, (req, res) => {
  res.json({
    status: "success",
    message: `Welcome ${req.user.userId}, your role is ${req.user.role}`,
  });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🎰 Nova Play server running on port ${PORT}`);
});
