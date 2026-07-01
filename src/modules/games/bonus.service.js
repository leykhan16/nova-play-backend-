const pool = require("../../config/db");
const { credit } = require("../wallet/wallet.service");

// Bonus percentages
const BONUS_RATES = {
  winner_bonus: 0.1, // 10% of bet on win
  consolation: 0.05, // 5% of bet on loss
};

// Award bonus after a bet is settled
const awardBonus = async (
  client,
  userId,
  betId,
  betAmount,
  currency,
  outcome,
) => {
  const bonusType = outcome === "win" ? "winner_bonus" : "consolation";
  const bonusAmount = parseFloat(betAmount) * BONUS_RATES[bonusType];

  // Insert bonus record
  const bonusResult = await client.query(
    `INSERT INTO bonuses (user_id, bet_id, bonus_type, amount, currency, status)
     VALUES ($1, $2, $3, $4, $5, 'pending')
     RETURNING *`,
    [userId, betId, bonusType, bonusAmount, currency],
  );

  const bonus = bonusResult.rows[0];

  // Get wallet
  const walletResult = await client.query(
    `SELECT id FROM wallets WHERE user_id = $1 AND currency = $2`,
    [userId, currency],
  );

  if (walletResult.rows.length === 0) {
    throw new Error("Wallet not found");
  }

  // Credit bonus to wallet
  await credit(
    client,
    walletResult.rows[0].id,
    bonusAmount,
    currency,
    "bonus",
    bonus.id,
  );

  // Mark bonus as credited
  await client.query(`UPDATE bonuses SET status = 'credited' WHERE id = $1`, [
    bonus.id,
  ]);

  return {
    ...bonus,
    status: "credited",
  };
};

// Get bonus history for a user
const getBonusHistory = async (userId) => {
  const result = await pool.query(
    `SELECT b.*, bet.amount as bet_amount, bet.outcome
     FROM bonuses b
     JOIN bets bet ON b.bet_id = bet.id
     WHERE b.user_id = $1
     ORDER BY b.created_at DESC`,
    [userId],
  );

  return result.rows;
};

module.exports = { awardBonus, getBonusHistory };
