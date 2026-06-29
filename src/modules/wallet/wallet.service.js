const pool = require("../../config/db");

// Get wallet and calculated balance for a user
const getWallet = async (userId) => {
  const walletResult = await pool.query(
    `SELECT id, currency, created_at FROM wallets WHERE user_id = $1`,
    [userId],
  );

  if (walletResult.rows.length === 0) {
    throw new Error("Wallet not found");
  }

  const wallet = walletResult.rows[0];

  // Calculate balance from ledger
  const balanceResult = await pool.query(
    `SELECT COALESCE(SUM(amount), 0) AS balance
     FROM transactions
     WHERE wallet_id = $1 AND status = 'completed'`,
    [wallet.id],
  );

  return {
    ...wallet,
    balance: parseFloat(balanceResult.rows[0].balance),
  };
};

// Get transaction history for a user
const getTransactions = async (userId) => {
  const walletResult = await pool.query(
    `SELECT id FROM wallets WHERE user_id = $1`,
    [userId],
  );

  if (walletResult.rows.length === 0) {
    throw new Error("Wallet not found");
  }

  const walletId = walletResult.rows[0].id;

  const result = await pool.query(
    `SELECT id, amount, currency, transaction_type, status, reference_id, created_at
     FROM transactions
     WHERE wallet_id = $1
     ORDER BY created_at DESC`,
    [walletId],
  );

  return result.rows;
};

// Internal credit function — used by payments and game payout
const credit = async (
  client,
  walletId,
  amount,
  currency,
  transactionType,
  referenceId = null,
) => {
  const result = await client.query(
    `INSERT INTO transactions (wallet_id, amount, currency, transaction_type, status, reference_id)
     VALUES ($1, $2, $3, $4, 'completed', $5)
     RETURNING *`,
    [walletId, Math.abs(amount), currency, transactionType, referenceId],
  );

  return result.rows[0];
};

// Internal debit function — used by bet placement
const debit = async (
  client,
  walletId,
  amount,
  currency,
  transactionType,
  referenceId = null,
) => {
  // Check balance first
  const balanceResult = await client.query(
    `SELECT COALESCE(SUM(amount), 0) AS balance
     FROM transactions
     WHERE wallet_id = $1 AND status = 'completed'`,
    [walletId],
  );

  const balance = parseFloat(balanceResult.rows[0].balance);

  if (balance < amount) {
    throw new Error("Insufficient balance");
  }

  const result = await client.query(
    `INSERT INTO transactions (wallet_id, amount, currency, transaction_type, status, reference_id)
     VALUES ($1, $2, $3, $4, 'completed', $5)
     RETURNING *`,
    [walletId, -Math.abs(amount), currency, transactionType, referenceId],
  );

  return result.rows[0];
};

module.exports = { getWallet, getTransactions, credit, debit };
