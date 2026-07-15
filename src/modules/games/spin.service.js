const pool = require("../../config/db");
const { generateServerSeed, hashServerSeed } = require("./provably-fair");
const { debit, credit } = require("../wallet/wallet.service");
const { awardBonus } = require("./bonus.service");
const { notifyAdminBigWin } = require("../../config/notifications");
const crypto = require("crypto");
const {
  notifyAdminBigWin,
  notifyAdminJackpot,
} = require("../../config/notifications");

// Roll 0-999:
// 0-599  → loss         (60%)
// 600-699 → prize       (10%)  ← prize higher than cash wins
// 700-799 → $1,000      (10%)
// 800-869 → $10,000     (7%)
// 870-929 → $50,000     (6%)
// 930-999 → bonus spin  (7%) → re-roll once for another prize
const deriveOutcome = (serverSeed) => {
  const hash = crypto.createHash("sha256").update(serverSeed).digest("hex");
  const a = parseInt(hash.slice(0, 2), 16);
  const b = parseInt(hash.slice(2, 4), 16);
  const c = parseInt(hash.slice(4, 6), 16);
  const roll = (a * 65536 + b * 256 + c) % 1000;

  if (roll < 600) return { tier: "loss", payout: 0, roll };
  if (roll < 700) return { tier: "prize", payout: 0, roll };
  if (roll < 800) return { tier: "1000", payout: 1000, roll };
  if (roll < 870) return { tier: "10000", payout: 10000, roll };

  // 13% chance
  return { tier: "50000", payout: 50000, roll };
};

const getRandomPrize = async (client) => {
  try {
    const result = await client.query(
      `SELECT * FROM prizes WHERE prize_type != 'cash' ORDER BY RANDOM() LIMIT 1`,
    );
    if (result.rows.length > 0) return result.rows[0];
  } catch {}
  return null;
};

const spin = async (userId, betAmount, currency) => {
  const bet = parseFloat(betAmount);
  if (isNaN(bet) || bet <= 0) throw new Error("Invalid bet amount");
  if (bet < 100) throw new Error("Minimum spin amount is $100");

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const walletRes = await client.query(
      `SELECT id FROM wallets WHERE user_id = $1 AND currency = $2`,
      [userId, currency],
    );
    if (walletRes.rows.length === 0) throw new Error("Wallet not found");
    const walletId = walletRes.rows[0].id;

    const serverSeed = generateServerSeed();
    const seedHash = hashServerSeed(serverSeed);

    const gameRes = await client.query(
      `INSERT INTO games (seed_hash, status, started_at, ended_at)
       VALUES ($1, 'crashed', NOW(), NOW()) RETURNING id`,
      [seedHash],
    );
    const gameId = gameRes.rows[0].id;

    const betRes = await client.query(
      `INSERT INTO bets (user_id, game_id, amount, currency, outcome)
       VALUES ($1, $2, $3, $4, 'pending') RETURNING *`,
      [userId, gameId, bet, currency],
    );
    const betRecord = betRes.rows[0];

    await debit(client, walletId, bet, currency, "bet", betRecord.id);

    const outcome = deriveOutcome(serverSeed);

    // ── LOSS ─────────────────────────────────────────────────────────────────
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
        message: `💀 House wins! Consolation: $${parseFloat(bonus.amount).toFixed(2)}`,
      };
    }

    // ── WIN ───────────────────────────────────────────────────────────────────
    let prize = null;
    let payout = outcome.payout;
    let prizeId = null;

    // Record spin result
    const spinRes = await client.query(
      `INSERT INTO spin_results
     (user_id, game_id, bet_amount, currency, prize_tier, prize_id, payout, seed_hash, status)
   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'completed') RETURNING *`,
      [
        userId,
        gameId,
        bet,
        currency,
        outcome.tier,
        prizeId,
        outcome.tier === "prize" ? 0 : payout, // physical prizes don't add to wallet
        seedHash,
      ],
    );

    // Update bet
    await client.query(`UPDATE bets SET outcome='win', payout=$1 WHERE id=$2`, [
      outcome.tier === "prize" ? 0 : payout,
      betRecord.id,
    ]);

    // Only credit wallet for CASH prizes
    if (outcome.tier !== "prize") {
      await credit(client, walletId, payout, currency, "payout", betRecord.id);
    }

    // Update game multiplier
    const multiplier = bet > 0 && outcome.tier !== "prize" ? payout / bet : 1;
    await client.query(`UPDATE games SET crash_point=$1 WHERE id=$2`, [
      multiplier,
      gameId,
    ]);

    // Award winner bonus
    const bonus = await awardBonus(
      client,
      userId,
      betRecord.id,
      bet,
      currency,
      "win",
    );
    await client.query("COMMIT");

    // After COMMIT — notify admin of jackpot
    if (outcome.tier === "prize" && prize) {
      const userRes = await pool.query(
        "SELECT username, email FROM users WHERE id=$1",
        [userId],
      );
      const user = userRes.rows[0];

      // Email notification
      notifyAdminJackpot(
        user?.username,
        userId,
        prize.name,
        prize.estimated_value,
        "Spin & Win",
        gameId,
      ).catch(() => {});
    }

    if (payout >= 10000) {
      const userRes = await pool.query(
        "SELECT username FROM users WHERE id=$1",
        [userId],
      );
      notifyAdminBigWin(userRes.rows[0]?.username, payout, "Spin & Win").catch(
        () => {},
      );
    }

    return {
      prize_tier: outcome.tier,
      payout,
      prize,
      bonus_awarded: bonus.amount,
      server_seed: serverSeed,
      seed_hash: seedHash,
      roll: outcome.roll,
      spin: spinRes.rows[0],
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

const getSpinHistory = async (userId) => {
  const result = await pool.query(
    `SELECT sr.*, p.name AS prize_name, p.image_url
     FROM spin_results sr
     LEFT JOIN prizes p ON sr.prize_id = p.id
     WHERE sr.user_id = $1
     ORDER BY sr.created_at DESC LIMIT 20`,
    [userId],
  );
  return result.rows;
};

module.exports = { spin, getSpinHistory };
