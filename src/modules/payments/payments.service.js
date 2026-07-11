const pool = require("../../config/db");
const { credit } = require("../wallet/wallet.service");
const crypto = require("crypto");

// Generate unique payment reference
const generateReference = () => {
  return `NP-${Date.now()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
};

// User initiates a payment — admin will push details via Socket.io
const initiatePayment = async (
  userId,
  { amount, currency, payment_method },
  io,
) => {
  // Minimum deposit validation
  if (parseFloat(amount) < 100) {
    throw new Error("Minimum deposit amount is $100");
  }

  const walletResult = await pool.query(
    "SELECT id FROM wallets WHERE user_id = $1 AND currency = $2",
    [userId, currency || "USD"],
  );

  if (walletResult.rows.length === 0) {
    throw new Error("Wallet not found");
  }

  const walletId = walletResult.rows[0].id;
  const payment_reference = generateReference();

  const result = await pool.query(
    `INSERT INTO payments 
      (user_id, wallet_id, amount, currency, payment_method, status, payment_reference)
     VALUES ($1, $2, $3, $4, $5, 'pending', $6)
     RETURNING *`,
    [
      userId,
      walletId,
      amount,
      currency || "USD",
      payment_method,
      payment_reference,
    ],
  );

  const payment = result.rows[0];

  // Get user details for admin notification
  const userResult = await pool.query(
    "SELECT username, email FROM users WHERE id = $1",
    [userId],
  );

  const user = userResult.rows[0];

  // Notify admins in real-time — they need to send payment details
  io.to("admins").emit("payment_initiated", {
    payment_id: payment.id,
    user_id: userId,
    username: user.username,
    email: user.email,
    amount: payment.amount,
    currency: payment.currency,
    payment_method: payment.payment_method,
    reference: payment.payment_reference,
    timestamp: new Date().toISOString(),
  });

  return {
    payment,
    message:
      "Payment request received. Payment details will be sent to you shortly by an admin.",
  };
};

// Admin pushes payment details to user
const sendPaymentDetails = async (adminId, paymentId, details, io) => {
  const result = await pool.query(
    `SELECT p.*, u.username FROM payments p
     JOIN users u ON p.user_id = u.id
     WHERE p.id = $1 AND p.status = 'pending'`,
    [paymentId],
  );

  if (result.rows.length === 0) {
    throw new Error("Payment not found or already processed");
  }

  const payment = result.rows[0];

  await pool.query(
    `UPDATE payments SET admin_id = $1, updated_at = NOW() WHERE id = $2`,
    [adminId, paymentId],
  );

  // Push payment details to the specific user
  io.emit(`payment_details_${payment.user_id}`, {
    payment_id: payment.id,
    amount: payment.amount,
    currency: payment.currency,
    payment_method: payment.payment_method,
    reference: payment.payment_reference,
    details,
    message: `Please send ${payment.amount} ${payment.currency} using the details below.`,
    timestamp: new Date().toISOString(),
  });

  return payment;
};

// User confirms they have sent payment
const confirmPaymentSent = async (userId, paymentId, io) => {
  const result = await pool.query(
    `UPDATE payments 
     SET status = 'confirming', updated_at = NOW()
     WHERE id = $1 AND user_id = $2 AND status = 'pending'
     RETURNING *`,
    [paymentId, userId],
  );

  if (result.rows.length === 0) {
    throw new Error("Payment not found or already processed");
  }

  const payment = result.rows[0];

  const userResult = await pool.query(
    "SELECT username, email FROM users WHERE id = $1",
    [userId],
  );

  const user = userResult.rows[0];

  // Notify admins to verify
  io.to("admins").emit("payment_confirming", {
    payment_id: payment.id,
    user: user.username,
    amount: payment.amount,
    currency: payment.currency,
    payment_method: payment.payment_method,
    reference: payment.payment_reference,
    timestamp: new Date().toISOString(),
  });

  return payment;
};

// Get payment history for a user
const getUserPayments = async (userId) => {
  const result = await pool.query(
    `SELECT id, amount, currency, payment_method, status, 
            payment_reference, created_at, updated_at
     FROM payments
     WHERE user_id = $1
     ORDER BY created_at DESC`,
    [userId],
  );

  return result.rows;
};

// Admin — get all confirming payments
const getPendingPayments = async () => {
  const result = await pool.query(
    `SELECT p.*, u.username, u.email
     FROM payments p
     JOIN users u ON p.user_id = u.id
     WHERE p.status IN ('pending', 'confirming')
     ORDER BY p.updated_at ASC`,
  );

  return result.rows;
};

// Admin approves payment — credits wallet atomically
const approvePayment = async (adminId, paymentId, io) => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Pessimistic lock — prevent double approval
    const paymentResult = await client.query(
      `SELECT * FROM payments 
       WHERE id = $1 AND status = 'confirming'
       FOR UPDATE`,
      [paymentId],
    );

    if (paymentResult.rows.length === 0) {
      throw new Error("Payment not found or already processed");
    }

    const payment = paymentResult.rows[0];

    // Mark payment completed
    await client.query(
      `UPDATE payments 
       SET status = 'completed', admin_id = $1, updated_at = NOW()
       WHERE id = $2`,
      [adminId, paymentId],
    );

    // Credit wallet via internal ledger function
    await credit(
      client,
      payment.wallet_id,
      payment.amount,
      payment.currency,
      "deposit",
      payment.id,
    );

    await client.query("COMMIT");

    // Notify user in real-time
    io.emit(`payment_approved_${payment.user_id}`, {
      payment_id: payment.id,
      amount: payment.amount,
      currency: payment.currency,
      message: "Your payment has been approved. Your wallet has been credited.",
    });

    return payment;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
};

// Admin rejects payment
const rejectPayment = async (adminId, paymentId, notes, io) => {
  const result = await pool.query(
    `UPDATE payments
     SET status = 'failed', admin_id = $1, notes = $2, updated_at = NOW()
     WHERE id = $3 AND status = 'confirming'
     RETURNING *`,
    [adminId, notes, paymentId],
  );

  if (result.rows.length === 0) {
    throw new Error("Payment not found or already processed");
  }

  const payment = result.rows[0];

  // Notify user in real-time
  io.emit(`payment_rejected_${payment.user_id}`, {
    payment_id: payment.id,
    amount: payment.amount,
    currency: payment.currency,
    notes,
    message: "Your payment was rejected. Please contact support.",
  });

  return payment;
};

module.exports = {
  initiatePayment,
  sendPaymentDetails,
  confirmPaymentSent,
  getUserPayments,
  getPendingPayments,
  approvePayment,
  rejectPayment,
};
