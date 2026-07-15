const gamesService = require("./games.service");

const createGame = async (req, res) => {
  try {
    const game = await gamesService.createGame();
    return res.status(201).json({
      status: "success",
      message: "New game round created",
      data: game,
    });
  } catch (err) {
    console.error("Create game error:", err);
    return res
      .status(500)
      .json({ status: "error", message: "Could not create game" });
  }
};

const startGame = async (req, res) => {
  try {
    const { gameId } = req.params;
    const io = req.app.get("io");
    const game = await gamesService.startGame(gameId);
    io.emit("game_started", {
      game_id: game.id,
      seed_hash: game.seed_hash,
      started_at: game.started_at,
    });
    return res
      .status(200)
      .json({ status: "success", message: "Game started", data: game });
  } catch (err) {
    console.error("Start game error:", err);
    return res
      .status(500)
      .json({ status: "error", message: "Could not start game" });
  }
};

const endGame = async (req, res) => {
  try {
    const { gameId } = req.params;
    const { crashPoint, serverSeed } = req.body;
    const io = req.app.get("io");
    const game = await gamesService.endGame(gameId, crashPoint, serverSeed);
    io.emit("game_crashed", {
      game_id: game.id,
      crash_point: game.crash_point,
      server_seed: serverSeed,
      seed_hash: game.seed_hash,
    });
    return res.status(200).json({
      status: "success",
      message: `Game crashed at ${game.crash_point}x`,
      data: game,
    });
  } catch (err) {
    console.error("End game error:", err);
    return res
      .status(500)
      .json({ status: "error", message: "Could not end game" });
  }
};

const placeBet = async (req, res) => {
  try {
    const { gameId } = req.params;
    const { amount, currency } = req.body;
    if (!amount || amount <= 0)
      return res
        .status(400)
        .json({ status: "error", message: "Valid amount is required" });
    const bet = await gamesService.placeBet(
      req.user.userId,
      gameId,
      amount,
      currency || "USD",
    );
    return res.status(201).json({
      status: "success",
      message: "Bet placed successfully",
      data: bet,
    });
  } catch (err) {
    if (err.message === "Insufficient balance")
      return res.status(400).json({ status: "error", message: err.message });
    if (err.message === "Game has already started — bets are closed")
      return res.status(400).json({ status: "error", message: err.message });
    console.error("Place bet error:", err);
    return res
      .status(500)
      .json({ status: "error", message: "Could not place bet" });
  }
};

const cashOut = async (req, res) => {
  try {
    const { betId } = req.params;
    const { currentMultiplier } = req.body;
    const io = req.app.get("io");

    const result = await gamesService.cashOut(
      req.user.userId,
      betId,
      currentMultiplier,
    );

    // Fire jackpot socket if physical prize won
    if (result.physicalPrize) {
      io.to("admins").emit("jackpot_won", {
        username: req.user.userId,
        prize: result.physicalPrize.name,
        value: result.physicalPrize.estimated_value,
        game: "Crash",
        timestamp: new Date().toISOString(),
      });
    }

    return res.status(200).json({
      status: "success",
      message: result.physicalPrize
        ? `🏆 JACKPOT! You won a ${result.physicalPrize.name}!`
        : `🎉 Cashed out at ${currentMultiplier}x — $${result.payout}`,
      data: result,
    });
  } catch (err) {
    if (
      err.message === "Bet already settled" ||
      err.message === "Game already crashed"
    ) {
      return res.status(400).json({ status: "error", message: err.message });
    }
    console.error("Cash out error:", err);
    return res
      .status(500)
      .json({ status: "error", message: "Could not process cashout" });
  }
};

const getGameHistory = async (req, res) => {
  try {
    const games = await gamesService.getGameHistory();
    return res.status(200).json({ status: "success", data: games });
  } catch (err) {
    console.error("Get game history error:", err);
    return res
      .status(500)
      .json({ status: "error", message: "Could not retrieve game history" });
  }
};

const verifyGame = async (req, res) => {
  try {
    const { gameId } = req.params;
    const { serverSeed } = req.body;
    if (!serverSeed)
      return res.status(400).json({
        status: "error",
        message: "Server seed is required for verification",
      });
    const result = await gamesService.verifyGame(gameId, serverSeed);
    return res.status(200).json({ status: "success", data: result });
  } catch (err) {
    console.error("Verify game error:", err);
    return res
      .status(500)
      .json({ status: "error", message: "Could not verify game" });
  }
};

module.exports = {
  createGame,
  startGame,
  endGame,
  placeBet,
  cashOut,
  getGameHistory,
  verifyGame,
};
