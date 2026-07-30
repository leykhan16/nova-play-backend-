const pool = require('../../config/db');
const { generateServerSeed, hashServerSeed } = require('./provably-fair');
const { debit, credit } = require('../wallet/wallet.service');
const { awardBonus } = require('./bonus.service');
const { notifyAdminBigWin } = require('../../config/notifications');
const crypto = require('crypto');

// ── OUTCOME DERIVATION ────────────────────────────────────────────────────────
// Roll 0-999:
// 0-599  = loss   (60%)
// 600-699 = prize (10%)
// 700-799 = $1K   (10%)
// 800-869 = $10K  (7%)
// 870-999 = $50K  (13%)
const deriveOutcome = (serverSeed) => {
  const hash = crypto.createHash('sha256').update(serverSeed).digest('hex')
  const a = parseInt(hash.slice(0, 2), 16)
  const b = parseInt(hash.slice(2, 4), 16)
  const c = parseInt(hash.slice(4, 6), 16)
  const roll = (a * 65536 + b * 256 + c) % 1000

  // 0-699  = loss   (70%)
  // 700-799 = prize  (10%)
  // 800-879 = $1K   (8%)
  // 880-939 = $5K   (6%)
  // 940-999 = $10K  (6%)
  if (roll < 700) return { tier: 'loss',  payout: 0,     roll }
  if (roll < 800) return { tier: 'prize', payout: 0,     roll }
  if (roll < 880) return { tier: '1000',  payout: 1000,  roll }
  if (roll < 940) return { tier: '5000',  payout: 5000,  roll }
  return              { tier: '10000', payout: 10000, roll }
};

// ── FETCH PHYSICAL PRIZE FROM DB ─────────────────────────────────────────────
const getRandomPrize = async (client) => {
  const result = await client.query(
    `SELECT id, name, description, prize_type, estimated_value, image_url
     FROM prizes
     WHERE prize_type != 'cash'
     ORDER BY RANDOM()
     LIMIT 1`
  );
  return result.rows[0] || null;
};

// ── MAIN SPIN FUNCTION ────────────────────────────────────────────────────────
const spin = async (userId, betAmount, currency) => {
  const bet = parseFloat(betAmount);
  if (isNaN(bet) || bet <= 0) throw new Error('Invalid bet amount');
  if (bet < 100) throw new Error('Minimum spin amount is $100');

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // 1. Get wallet
    const walletRes = await client.query(
      `SELECT id FROM wallets WHERE user_id = $1 AND currency = $2`,
      [userId, currency]
    );
    if (walletRes.rows.length === 0) throw new Error('Wallet not found');
    const walletId = walletRes.rows[0].id;

    // 2. Generate provably fair seed
    const serverSeed = generateServerSeed();
    const seedHash   = hashServerSeed(serverSeed);

    // 3. Create game record
    const gameRes = await client.query(
      `INSERT INTO games (seed_hash, status, started_at, ended_at)
       VALUES ($1, 'crashed', NOW(), NOW()) RETURNING id`,
      [seedHash]
    );
    const gameId = gameRes.rows[0].id;

    // 4. Create bet record
    const betRes = await client.query(
      `INSERT INTO bets (user_id, game_id, amount, currency, outcome)
       VALUES ($1, $2, $3, $4, 'pending') RETURNING *`,
      [userId, gameId, bet, currency]
    );
    const betRecord = betRes.rows[0];

    // 5. Debit wallet
    await debit(client, walletId, bet, currency, 'bet', betRecord.id);

    // 6. Derive outcome
    const outcome = deriveOutcome(serverSeed);

    // ── LOSS ──────────────────────────────────────────────────────────────────
    if (outcome.tier === 'loss') {
      await client.query(
        `INSERT INTO spin_results
           (user_id, game_id, bet_amount, currency, prize_tier, payout, seed_hash, status)
         VALUES ($1,$2,$3,$4,'loss',0,$5,'completed')`,
        [userId, gameId, bet, currency, seedHash]
      );
      await client.query(
        `UPDATE bets SET outcome='loss', payout=0 WHERE id=$1`,
        [betRecord.id]
      );
      await client.query(
        `UPDATE games SET crash_point=0 WHERE id=$1`,
        [gameId]
      );

      const bonus = await awardBonus(client, userId, betRecord.id, bet, currency, 'loss');
      await client.query('COMMIT');

      return {
        prize_tier:    'loss',
        payout:        0,
        prize:         null,
        bonus_awarded: bonus.amount,
        server_seed:   serverSeed,
        seed_hash:     seedHash,
        roll:          outcome.roll,
        spin:          { bet_amount: bet, currency, prize_tier: 'loss', payout: 0 },
        message:       `💀 House wins! Consolation: $${parseFloat(bonus.amount).toFixed(2)}`
      };
    }

    // ── PHYSICAL PRIZE ────────────────────────────────────────────────────────
    let prize   = null;
    let payout  = outcome.payout;
    let prizeId = null;

    if (outcome.tier === 'prize') {
      // THIS is the missing line — fetch the prize inside the transaction
      prize = await getRandomPrize(client);

      if (prize) {
        prizeId = prize.id;
        payout  = parseFloat(prize.estimated_value) || 0;

        // Link bet to prize
        await client.query(
          `INSERT INTO bet_prizes (bet_id, prize_id) VALUES ($1,$2)`,
          [betRecord.id, prize.id]
        );
      } else {
        // No prizes in DB — fallback to $1,000 cash
        outcome.tier = '1000';
        payout       = 1000;
      }
    }

    // 7. Record spin result
    const walletPayout = outcome.tier === 'prize' ? 0 : payout;

    const spinRes = await client.query(
      `INSERT INTO spin_results
         (user_id, game_id, bet_amount, currency, prize_tier, prize_id, payout, seed_hash, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'completed') RETURNING *`,
      [userId, gameId, bet, currency, outcome.tier, prizeId, walletPayout, seedHash]
    );

    // 8. Update bet
    await client.query(
      `UPDATE bets SET outcome='win', payout=$1 WHERE id=$2`,
      [walletPayout, betRecord.id]
    );

    // 9. Credit wallet for CASH prizes only
    if (outcome.tier !== 'prize') {
      await credit(client, walletId, payout, currency, 'payout', betRecord.id);
    }

    // 10. Update game multiplier
    const multiplier = bet > 0 && outcome.tier !== 'prize' ? payout / bet : 1;
    await client.query(
      `UPDATE games SET crash_point=$1 WHERE id=$2`,
      [multiplier, gameId]
    );

    // 11. Award winner bonus (10% of bet)
    const bonus = await awardBonus(client, userId, betRecord.id, bet, currency, 'win');

    await client.query('COMMIT');

    // 12. Post-commit notifications
    if (payout >= 10000 && outcome.tier !== 'prize') {
      const userRes = await pool.query('SELECT username FROM users WHERE id=$1', [userId]);
      notifyAdminBigWin(userRes.rows[0]?.username, payout, 'Spin & Win').catch(() => {});
    }

    const message = outcome.tier === 'prize'
      ? `🎉 You won a ${prize?.name || 'Physical Prize'}!`
      : `🎉 You won $${payout.toLocaleString()}!`;

    // 13. Return single source of truth
    return {
      prize_tier:    outcome.tier,
      payout:        walletPayout,
      prize:         prize ? {
        id:              prize.id,
        name:            prize.name,
        description:     prize.description,
        prize_type:      prize.prize_type,
        estimated_value: prize.estimated_value,
        image_url:       prize.image_url
      } : null,
      bonus_awarded: bonus.amount,
      server_seed:   serverSeed,
      seed_hash:     seedHash,
      roll:          outcome.roll,
      spin:          spinRes.rows[0],
      message
    };

  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

// ── HISTORY ───────────────────────────────────────────────────────────────────
const getSpinHistory = async (userId) => {
  const result = await pool.query(
    `SELECT sr.*, p.name AS prize_name, p.image_url
     FROM spin_results sr
     LEFT JOIN prizes p ON sr.prize_id = p.id
     WHERE sr.user_id = $1
     ORDER BY sr.created_at DESC LIMIT 20`,
    [userId]
  );
  return result.rows;
};

module.exports = { spin, getSpinHistory };
