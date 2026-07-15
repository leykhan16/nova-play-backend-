const pool = require("../../config/db");
const {
  generateServerSeed,
  hashServerSeed,
  generateCrashPoint,
  verifyRound,
} = require("./provably-fair");
const { debit, credit } = require("../wallet/wallet.service");
const { awardBonus } = require("./bonus.service");
const { awardPhysicalPrize } = require("./prize.service");
// Create a new game round — called before round starts
const createGame = async () => {
  const serverSeed = generateServerSeed();
  const seedHash = hashServerSeed(serverSeed);
  const crashPoint = generateCrashPoint(serverSeed);

  // Store server_seed temporarily in a separate secure field
  // Only seed_hash is exposed to players before the round
  const result = await pool.query(
    `INSERT INTO games (seed_hash, crash_point, status)
     VALUES ($1, $2, 'waiting')
     RETURNING id, seed_hash, status`,
    [seedHash, crashPoint],
  );

  // Return game without crash_point or server_seed — hidden until round ends
  return {
    ...result.rows[0],
    _serverSeed: serverSeed, // kept in memory only, never sent to client
  };
};

// Start a game round
const startGame = async (gameId) => {
  const result = await pool.query(
    `UPDATE games 
     SET status = 'running', started_at = NOW()
     WHERE id = $1 AND status = 'waiting'
     RETURNING id, seed_hash, status, started_at`,
    [gameId],
  );

  if (result.rows.length === 0) {
    throw new Error("Game not found or already started");
  }

  return result.rows[0];
};

// End a game round — reveal crash point and server seed
const endGame = async (gameId, crashPoint, serverSeed) => {
  const result = await pool.query(
    `UPDATE games
     SET status = 'crashed', crash_point = $1, ended_at = NOW()
     WHERE id = $2 AND status = 'running'
     RETURNING *`,
    [crashPoint, gameId],
  );
  // Award consolation bonus to all losing bets
  const losingBets = await pool.query(
    `SELECT * FROM bets WHERE game_id = $1 AND outcome = 'loss'`,
    [gameId],
  );

  for (const losingBet of losingBets.rows) {
    const losingClient = await pool.connect();
    try {
      await losingClient.query("BEGIN");
      await awardBonus(
        losingClient,
        losingBet.user_id,
        losingBet.id,
        losingBet.amount,
        losingBet.currency,
        "loss",
      );
      await losingClient.query("COMMIT");
    } catch (err) {
      await losingClient.query("ROLLBACK");
      console.error("Bonus award error:", err);
    } finally {
      losingClient.release();
    }
  }

  if (result.rows.length === 0) {
    throw new Error("Game not found or not running");
  }

  const game = result.rows[0];

  // Process all bets that didn't cash out — they lose
  await pool.query(
    `UPDATE bets SET outcome = 'loss'
     WHERE game_id = $1 AND outcome = 'pending'`,
    [gameId],
  );

  return {
    ...game,
    serverSeed, // now revealed so players can verify
  };
};

// Place a bet
const placeBet = async (userId, gameId, amount, currency) => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Verify game is in waiting state
    const gameResult = await client.query(
      `SELECT id, status FROM games WHERE id = $1 FOR UPDATE`,
      [gameId],
    );

    if (gameResult.rows.length === 0) {
      throw new Error("Game not found");
    }

    if (gameResult.rows[0].status !== "waiting") {
      throw new Error("Game has already started — bets are closed");
    }

    // Get wallet
    const walletResult = await client.query(
      `SELECT id FROM wallets WHERE user_id = $1 AND currency = $2`,
      [userId, currency],
    );

    if (walletResult.rows.length === 0) {
      throw new Error("Wallet not found");
    }

    const walletId = walletResult.rows[0].id;

    // Insert bet record
    const betResult = await client.query(
      `INSERT INTO bets (user_id, game_id, amount, currency, outcome)
       VALUES ($1, $2, $3, $4, 'pending')
       RETURNING *`,
      [userId, gameId, amount, currency],
    );

    const bet = betResult.rows[0];

    // Debit wallet — bet amount locked
    await debit(client, walletId, amount, currency, "bet", bet.id);

    // Award winner bonus
    await awardBonus(client, userId, betId, bet.amount, bet.currency, "win");

    await client.query("COMMIT");

    return bet;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
};

// Cash out — player exits before crash
const cashOut = async (userId, betId, currentMultiplier) => {
  const client = await pool.connect();

  try {
    if (physicalPrize) {
      // Socket notification to all admins
      // We need io here — pass it through or emit from controller
      // Store in result and handle in controller
    }
    return {
      bet,
      payout,
      multiplier_cashout: currentMultiplier,
      physicalPrize,
    };
    await client.query("BEGIN");

    // Lock the bet row
    const betResult = await client.query(
      `SELECT b.*, g.status as game_status, g.crash_point
       FROM bets b
       JOIN games g ON b.game_id = g.id
       WHERE b.id = $1 AND b.user_id = $2
       FOR UPDATE`,
      [betId, userId],
    );

    if (betResult.rows.length === 0) {
      throw new Error("Bet not found");
    }

    const bet = betResult.rows[0];

    if (bet.outcome !== "pending") {
      throw new Error("Bet already settled");
    }

    if (bet.game_status !== "running") {
      throw new Error("Game is not running");
    }

    // Verify cashout multiplier is before crash point
    if (currentMultiplier >= bet.crash_point) {
      throw new Error("Game already crashed");
    }

    const payout = parseFloat(bet.amount) * currentMultiplier;

    // Update bet as won
    await client.query(
      `UPDATE bets
       SET outcome = 'win', multiplier_cashout = $1, payout = $2
       WHERE id = $3`,
      [currentMultiplier, payout, betId],
    );

    // Get wallet and credit payout
    const walletResult = await client.query(
      `SELECT id FROM wallets WHERE user_id = $1 AND currency = $2`,
      [userId, bet.currency],
    );

    await credit(
      client,
      walletResult.rows[0].id,
      payout,
      bet.currency,
      "payout",
      betId,
    );
    // Physical prize trigger — rare event at 10x+ cashout
    let physicalPrize = null;
    if (currentMultiplier >= 10) {
      // 15% chance of prize at 10x+, 30% at 20x+, 50% at 50x+
      const prizeChance =
        currentMultiplier >= 50 ? 0.5 : currentMultiplier >= 20 ? 0.3 : 0.15;

      if (Math.random() < prizeChance) {
        physicalPrize = await awardPhysicalPrize(
          client,
          userId,
          betId,
          bet.game_id,
          "Crash",
        );
      }
    }
    await client.query("COMMIT");

    return {
      bet,
      payout,
      multiplier_cashout: currentMultiplier,
      physicalPrize,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
};

// Get game history
const getGameHistory = async (limit = 20) => {
  const result = await pool.query(
    `SELECT id, seed_hash, crash_point, status, started_at, ended_at
     FROM games
     WHERE status = 'crashed'
     ORDER BY ended_at DESC
     LIMIT $1`,
    [limit],
  );

  return result.rows;
};

// Verify a past round — anyone can call this
const verifyGame = async (gameId, serverSeed) => {
  const result = await pool.query(
    `SELECT id, seed_hash, crash_point, status FROM games WHERE id = $1`,
    [gameId],
  );

  if (result.rows.length === 0) {
    throw new Error("Game not found");
  }

  const game = result.rows[0];

  if (game.status !== "crashed") {
    throw new Error("Game has not ended yet");
  }

  const verification = verifyRound(
    serverSeed,
    game.seed_hash,
    parseFloat(game.crash_point),
  );

  return {
    game_id: gameId,
    published_hash: game.seed_hash,
    claimed_crash_point: game.crash_point,
    ...verification,
  };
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
