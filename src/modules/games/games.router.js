const express = require("express");
const router = express.Router();
const gamesController = require("./games.controller");
const { authenticate, authorizeAdmin } = require("../../middleware/auth");
const spinService = require("./spin.service");
const { awardBonus } = require("./bonus.service");
const { getBonusHistory } = require("./bonus.service");
const { getSpinHistory } = require("./spin.service");
const pool = require("../../config/db");
const { spinLimiter } = require("../../middleware/security/rateLimiter");
const {
  detectSuspiciousActivity,
} = require("../../middleware/security/activityMonitor");

// Spin & Win
router.post("/spin", authenticate, async (req, res) => {
  try {
    const { betAmount, currency } = req.body;

    if (!betAmount || betAmount <= 0) {
      return res.status(400).json({
        status: "error",
        message: "Valid bet amount is required",
      });
    }

    // Check for suspicious activity
    await detectSuspiciousActivity(req.user.userId, betAmount, "spin");

    const result = await spinService.spin(
      req.user.userId,
      betAmount,
      currency || "USD",
    );

    // Broadcast big wins to all players
    if (result.payout >= 10000) {
      const io = req.app.get("io");
      io.emit("big_win", {
        username: req.user.userId,
        prize_tier: result.prize_tier,
        payout: result.payout,
        message: result.message,
      });
    }

    return res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (err) {
    if (err.message === "Insufficient balance") {
      return res.status(400).json({ status: "error", message: err.message });
    }
    console.error("Spin error:", err);
    return res
      .status(500)
      .json({ status: "error", message: "Could not process spin" });
  }
});

// Spin history
router.get("/spin/history", authenticate, async (req, res) => {
  try {
    const history = await getSpinHistory(req.user.userId);
    return res.status(200).json({ status: "success", data: history });
  } catch (err) {
    return res
      .status(500)
      .json({ status: "error", message: "Could not retrieve spin history" });
  }
});

// Bonus history
router.get("/bonuses", authenticate, async (req, res) => {
  try {
    const bonuses = await getBonusHistory(req.user.userId);
    return res.status(200).json({ status: "success", data: bonuses });
  } catch (err) {
    return res
      .status(500)
      .json({ status: "error", message: "Could not retrieve bonuses" });
  }
});

// Public routes
router.get("/history", gamesController.getGameHistory);
router.post("/:gameId/verify", gamesController.verifyGame);

// Player routes
router.post("/:gameId/bet", authenticate, gamesController.placeBet);
router.post("/bet/:betId/cashout", authenticate, gamesController.cashOut);

// Admin routes
router.post(
  "/create",
  authenticate,
  authorizeAdmin,
  gamesController.createGame,
);
router.post(
  "/:gameId/start",
  authenticate,
  authorizeAdmin,
  gamesController.startGame,
);
router.post(
  "/:gameId/end",
  authenticate,
  authorizeAdmin,
  gamesController.endGame,
);

// Public prizes endpoint
router.get("/prizes", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, name, description, prize_type, estimated_value, currency, image_url
       FROM prizes
       WHERE prize_type != 'cash'
       ORDER BY estimated_value DESC`,
    );
    return res.status(200).json({ status: "success", data: result.rows });
  } catch (err) {
    console.error("Get prizes error:", err);
    return res
      .status(500)
      .json({ status: "error", message: "Could not retrieve prizes" });
  }
});

module.exports = router;
