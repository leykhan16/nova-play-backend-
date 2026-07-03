const pool = require("../../config/db");
const { generateServerSeed, hashServerSeed } = require("./provably-fair");
const { debit, credit } = require("../wallet/wallet.service");
const { awardBonus } = require("./bonus.service");
const crypto = require("crypto");

// Prize tier weights — harder to land bigger prizes
// Total weight = 1000
const PRIZE_TIERS = [
  { tier: "1000", payout: 1000, weight: 280 }, // 28% chance
  { tier: "10000", payout: 10000, weight: 120 }, // 12% chance
  { tier: "50000", payout: 50000, weight: 40 }, // 4%  chance
  { tier: "prize", payout: null, weight: 10 }, // 1%  chance
  { tier: "loss", payout: 0, weight: 550 }, // 55% chance — house wins
];

// Derive spin outcome from server seed — provably fair
const deriveSpinOutcome = (serverSeed) => {
  const hash = crypto.createHash("sha256").update(serverSeed).digest("hex");
  const hashInt = parseInt(hash.slice(0, 8), 16);

  // Map hash to 0-999 range
  const roll = hashInt % 1000;

  // Walk through tiers by cumulative weight
  let cumulative = 0;
  for (const tier of PRIZE_TIERS) {
    cumulative += tier.weight;
    if (roll < cumulative) {
      return tier;
    }
  }

  // Fallback to lowest tier
  return PRIZE_TIERS[0];
};

// Get a random physical prize from prizes table
const getRandomPrize = async (client) => {
  const result = await client.query(
    `SELECT * FROM prizes 
     WHERE prize_type != 'cash'
     ORDER BY RANDOM()
     LIMIT 1`,
  );

  return result.rows[0] || null;
};

// Execute a spin
const spin = async (userId, betAmount, currency) => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Get wallet and check balance
    const walletResult = await client.query(
      `SELECT id FROM wallets WHERE user_id = $1 AND currency = $2`,
      [userId, currency],
    );

    if (walletResult.rows.length === 0) {
      throw new Error("Wallet not found");
    }

    const walletId = walletResult.rows[0].id;

    // Generate provably fair seed for this spin
    const serverSeed = generateServerSeed();
    const seedHash = hashServerSeed(serverSeed);

    // Create a game record for this spin
    const gameResult = await client.query(
      `INSERT INTO games (seed_hash, status, started_at, ended_at)
       VALUES ($1, 'crashed', NOW(), NOW())
       RETURNING id`,
      [seedHash],
    );

    const gameId = gameResult.rows[0].id;

    // Debit bet amount
    const betResult = await client.query(
      `INSERT INTO bets (user_id, game_id, amount, currency, outcome)
       VALUES ($1, $2, $3, $4, 'pending')
       RETURNING *`,
      [userId, gameId, betAmount, currency],
    );

    const bet = betResult.rows[0];

    await debit(client, walletId, betAmount, currency, "bet", bet.id);

    // Derive outcome
    const outcome = deriveSpinOutcome(serverSeed);

    let prize = null;
    let payout = outcome.payout;
    let prizeId = null;

    // Handle loss — house wins
    if (outcome.tier === "loss") {
      // Record spin result
      const spinResult = await client.query(
        `INSERT INTO spin_results 
      (user_id, game_id, bet_amount, currency, prize_tier, payout, seed_hash, status)
     VALUES ($1, $2, $3, $4, 'loss', 0, $5, 'completed')
     RETURNING *`,
        [userId, gameId, betAmount, currency, seedHash],
      );

      await client.query(
        `UPDATE bets SET outcome = 'loss', payout = 0 WHERE id = $1`,
        [bet.id],
      );

      // Award consolation bonus on loss
      const bonus = await awardBonus(
        client,
        userId,
        bet.id,
        betAmount,
        currency,
        "loss",
      );

      await client.query("COMMIT");

      return {
        spin: spinResult.rows[0],
        prize_tier: "loss",
        payout: 0,
        prize: null,
        bonus_awarded: bonus.amount,
        server_seed: serverSeed,
        seed_hash: seedHash,
        message: `💀 Better luck next time! You earned a $${bonus.amount} consolation bonus.`,
      };
    }

    // If physical prize tier — pick a random prize
    if (outcome.tier === "prize") {
      prize = await getRandomPrize(client);
      if (prize) {
        prizeId = prize.id;
        payout = parseFloat(prize.estimated_value);

        // Record in bet_prizes
        await client.query(
          `INSERT INTO bet_prizes (bet_id, prize_id) VALUES ($1, $2)`,
          [bet.id, prize.id],
        );
      } else {
        // No physical prizes available — fallback to $1000
        outcome.tier = "1000";
        payout = 1000;
      }
    }

    // Record spin result
    const spinResult = await client.query(
      `INSERT INTO spin_results 
        (user_id, game_id, bet_amount, currency, prize_tier, prize_id, payout, seed_hash, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'completed')
       RETURNING *`,
      [
        userId,
        gameId,
        betAmount,
        currency,
        outcome.tier,
        prizeId,
        payout,
        seedHash,
      ],
    );

    // Update bet outcome
    await client.query(
      `UPDATE bets SET outcome = 'win', payout = $1 WHERE id = $2`,
      [payout, bet.id],
    );

    // Credit payout to wallet
    await credit(client, walletId, payout, currency, "payout", bet.id);

    // Update game with crash point (use payout ratio as multiplier)
    const multiplier =
      parseFloat(betAmount) > 0 ? payout / parseFloat(betAmount) : 1;
    await client.query(`UPDATE games SET crash_point = $1 WHERE id = $2`, [
      multiplier,
      gameId,
    ]);

    // Award winner bonus
    const bonus = await awardBonus(
      client,
      userId,
      bet.id,
      betAmount,
      currency,
      "win",
    );

    await client.query("COMMIT");

    return {
      spin: spinResult.rows[0],
      prize_tier: outcome.tier,
      payout,
      prize,
      bonus_awarded: bonus.amount,
      server_seed: serverSeed, // revealed immediately after spin
      seed_hash: seedHash,
      message: prize
        ? `🎉 You won a ${prize.name}!`
        : `🎉 You won $${payout.toLocaleString()}!`,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
};

// Get spin history for a user
const getSpinHistory = async (userId) => {
  const result = await pool.query(
    `SELECT sr.*, p.name as prize_name, p.image_url
     FROM spin_results sr
     LEFT JOIN prizes p ON sr.prize_id = p.id
     WHERE sr.user_id = $1
     ORDER BY sr.created_at DESC`,
    [userId],
  );

  return result.rows;
};

module.exports = { spin, getSpinHistory };
