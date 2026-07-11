const pool = require("../../config/db");
const { generateServerSeed, hashServerSeed } = require("./provably-fair");
const { debit, credit } = require("../wallet/wallet.service");
const { awardBonus } = require("./bonus.service");
const { notifyAdminBigWin } = require("../../config/notifications");
const crypto = require("crypto");

// Weighted outcome table — 70% loss overall
// Roll 0-999:
// 0-699   → loss   (70%)
// 700-799 → $1,000 (10%)
// 800-869 → $10,000 (7%)
// 870-929 → prize  (6%)
// 930-999 → $50,000 (7%)
const deriveOutcome = (serverSeed) => {
  const hash = crypto.createHash("sha256").update(serverSeed).digest("hex");
  const a = parseInt(hash.slice(0, 2), 16);
  const b = parseInt(hash.slice(2, 4), 16);
  const c = parseInt(hash.slice(4, 6), 16);
  const roll = (a * 65536 + b * 256 + c) % 1000;

  if (roll < 700) return { tier: "loss", payout: 0, roll };
  if (roll < 800) return { tier: "1000", payout: 1000, roll };
  if (roll < 870) return { tier: "10000", payout: 10000, roll };
  if (roll < 930) return { tier: "prize", payout: null, roll };
  return { tier: "50000", payout: 50000, roll };
};

const getRandomPrize = async (client) => {
  const result = await client.query(
    `SELECT * FROM prizes WHERE prize_type != 'cash' ORDER BY RANDOM() LIMIT 1`,
  );
  return result.rows[0] || null;
};

const spin = async (userId, betAmount, currency) => {
  const bet = parseFloat(betAmount);

  if (isNaN(bet) || bet <= 0) throw new Error("Invalid bet amount");
  if (bet < 100) throw new Error("Minimum spin amount is $100");

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Get wallet
    const walletRes = await client.query(
      `SELECT id FROM wallets WHERE user_id = $1 AND currency = $2`,
      [userId, currency],
    );
    if (walletRes.rows.length === 0) throw new Error("Wallet not found");
    const walletId = walletRes.rows[0].id;

    // Generate provably fair seed
    const serverSeed = generateServerSeed();
    const seedHash = hashServerSeed(serverSeed);

    // Create game record
    const gameRes = await client.query(
      `INSERT INTO games (seed_hash, status, started_at, ended_at)
       VALUES ($1, 'crashed', NOW(), NOW()) RETURNING id`,
      [seedHash],
    );
    const gameId = gameRes.rows[0].id;

    // Create bet record
    const betRes = await client.query(
      `INSERT INTO bets (user_id, game_id, amount, currency, outcome)
       VALUES ($1, $2, $3, $4, 'pending') RETURNING *`,
      [userId, gameId, bet, currency],
    );
    const betRecord = betRes.rows[0];

    // Debit wallet
    await debit(client, walletId, bet, currency, "bet", betRecord.id);

    // Derive outcome
    const outcome = deriveOutcome(serverSeed);

    // ── LOSS ──────────────────────────────────────────────────────────────────
    if (outcome.tier === "loss") {
      await client.query(
        `INSERT INTO spin_results
           (user_id, game_id, bet_amount, currency, prize_tier, payout, seed_hash, status)
         VALUES ($1,$2,$3,$4,'loss',0,$5,'completed')`,
        [userId, gameId, bet, currency, seedHash],
      );
      await client.query(
        `UPDATE bets SET outcome='loss', payout=0 WHERE id=$1`,
        [betRecord.id],
      );
      await client.query(`UPDATE games SET crash_point=0 WHERE id=$1`, [
        gameId,
      ]);

      const bonus = await awardBonus(
        client,
        userId,
        betRecord.id,
        bet,
        currency,
        "loss",
      );
      await client.query("COMMIT");

      return {
        prize_tier: "loss",
        payout: 0,
        prize: null,
        bonus_awarded: bonus.amount,
        server_seed: serverSeed,
        seed_hash: seedHash,
        roll: outcome.roll,
        spin: { bet_amount: bet, currency, prize_tier: "loss", payout: 0 },
        message: `💀 House wins! Consolation bonus: $${parseFloat(bonus.amount).toFixed(2)}`,
      };
    }

    // ── WIN (cash or prize) ───────────────────────────────────────────────────
    let prize = null;
    let payout = outcome.payout;
    let prizeId = null;

    if (outcome.tier === "prize") {
      prize = await getRandomPrize(client);
      if (prize) {
        prizeId = prize.id;
        payout = parseFloat(prize.estimated_value);
        await client.query(
          `INSERT INTO bet_prizes (bet_id, prize_id) VALUES ($1,$2)`,
          [betRecord.id, prize.id],
        );
      } else {
        // No prizes in DB yet — fallback to $1,000
        outcome.tier = "1000";
        payout = 1000;
      }
    }

    // Record spin result
    const spinRes = await client.query(
      `INSERT INTO spin_results
         (user_id, game_id, bet_amount, currency, prize_tier, prize_id, payout, seed_hash, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'completed') RETURNING *`,
      [userId, gameId, bet, currency, outcome.tier, prizeId, payout, seedHash],
    );

    await client.query(`UPDATE bets SET outcome='win', payout=$1 WHERE id=$2`, [
      payout,
      betRecord.id,
    ]);

    // Credit payout
    await credit(client, walletId, payout, currency, "payout", betRecord.id);

    // Update game multiplier
    const multiplier = bet > 0 ? payout / bet : 1;
    await client.query(`UPDATE games SET crash_point=$1 WHERE id=$2`, [
      multiplier,
      gameId,
    ]);

    // Award winner bonus — 10% of bet
    const bonus = await awardBonus(
      client,
      userId,
      betRecord.id,
      bet,
      currency,
      "win",
    );

    await client.query("COMMIT");

    // Notify admin of big wins
    if (payout >= 10000) {
      const userRes = await pool.query(
        "SELECT username FROM users WHERE id=$1",
        [userId],
      );
      notifyAdminBigWin(userRes.rows[0]?.username, payout, "Spin & Win").catch(
        () => {},
      );
    }

    const message =
      outcome.tier === "prize"
        ? `🎉 You won a ${prize?.name || "Physical Prize"}!`
        : `🎉 You won $${payout.toLocaleString()}!`;

    return {
      prize_tier: outcome.tier,
      payout,
      prize,
      bonus_awarded: bonus.amount,
      server_seed: serverSeed,
      seed_hash: seedHash,
      roll: outcome.roll,
      spin: spinRes.rows[0],
      message,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
};

const getSpinHistory = async (userId) => {
  const result = await pool.query(
    `SELECT sr.*, p.name AS prize_name, p.image_url
     FROM spin_results sr
     LEFT JOIN prizes p ON sr.prize_id = p.id
     WHERE sr.user_id = $1
     ORDER BY sr.created_at DESC
     LIMIT 20`,
    [userId],
  );
  return result.rows;
};

module.exports = { spin, getSpinHistory };
