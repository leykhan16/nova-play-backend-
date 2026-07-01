const express = require("express");
const router = express.Router();
const gamesController = require("./games.controller");
const { authenticate, authorizeAdmin } = require("../../middleware/auth");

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

module.exports = router;
