const pool = require("../../config/db");

const getWallet = async (userId) => {
  const walletResult = await pool.query(
    `SELECT id, currency, created_at FROM wallets WHERE user_id = $1`,
    [userId],
  );

  if (walletResult.rows.length === 0) {
    throw new Error("Wallet not found");
  }

  const wallet = walletResult.rows[0];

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

const debit = async (
  client,
  walletId,
  amount,
  currency,
  transactionType,
  referenceId = null,
) => {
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

const withdraw = async (userId, amount, currency) => {
  if (amount < 5000) {
    throw new Error("Minimum withdrawal amount is $5000");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const walletResult = await client.query(
      `SELECT id FROM wallets WHERE user_id = $1 AND currency = $2`,
      [userId, currency || "USD"],
    );

    if (walletResult.rows.length === 0) {
      throw new Error("Wallet not found");
    }

    const walletId = walletResult.rows[0].id;

    const transaction = await debit(
      client,
      walletId,
      amount,
      currency || "USD",
      "withdrawal",
      null,
    );

    // Store bank details as a note in transactions if provided
    if (bankDetails) {
      await client.query(
        `UPDATE transactions SET reference_id = $1 WHERE id = $2`,
        [JSON.stringify(bankDetails), transaction.id],
      );
    }

    await client.query("COMMIT");

    return transaction;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
};

module.exports = { getWallet, getTransactions, credit, debit, withdraw };
