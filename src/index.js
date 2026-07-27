const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const http = require("http");
const { Server } = require("socket.io");
require("dotenv").config();

const pool = require("./config/db");
const authRouter = require("./modules/auth/auth.router");

const gamesRouter = require("./modules/games/games.router");

const walletRouter = require("./modules/wallet/wallet.router");
const paymentsRouter = require("./modules/payments/payments.router");

const app = express();
const server = http.createServer(app);

const supportRouter = require("./modules/support/support.router");
app.use("/api/support", supportRouter);

// Socket.io setup
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

global._io = io;

// Make io accessible in route handlers
app.set("io", io);

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use("/api/games", gamesRouter);
app.use("/api/support", supportRouter);

// Health check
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

// Routes
const { authenticate } = require("./middleware/auth");
app.get("/api/protected", authenticate, (req, res) => {
  res.json({
    status: "success",
    message: `Welcome ${req.user.userId}, your role is ${req.user.role}`,
  });
});

app.use("/api/auth", authRouter);
app.use("/api/wallet", walletRouter);
app.use("/api/payments", paymentsRouter);

// Socket.io connection handler
io.on("connection", (socket) => {
  console.log(`🔌 Client connected: ${socket.id}`);

  // Admins join a dedicated room to receive payment notifications
  socket.on("join_admin_room", (data) => {
    if (data.role === "admin" || data.role === "super_admin") {
      socket.join("admins");
      console.log(`👮 Admin joined notification room: ${socket.id}`);
    }
  });

  socket.on("disconnect", () => {
    console.log(`🔌 Client disconnected: ${socket.id}`);
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`🎰 Nova Play server running on port ${PORT}`);
});
