const express = require("express");
const pool = require("../../config/db");
const router = express.Router();
const walletController = require("./wallet.controller");
const { authenticate } = require("../../middleware/auth");
const { withdraw } = require("./wallet.service");
const {
  withdrawLimiter,
  paymentLimiter,
} = require("../../middleware/security/rateLimiter");
const paymentsController = require("../payments/payments.controller");

router.get("/", authenticate, walletController.getWallet);
router.get("/transactions", authenticate, walletController.getTransactions);

router.post(
  "/initiate",
  authenticate,
  paymentLimiter,
  paymentsController.initiatePayment,
);

router.post("/withdraw", authenticate, async (req, res) => {
  try {
    const { amount, currency, bankDetails } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({
        status: "error",
        message: "Valid amount is required",
      });
    }

    const transaction = await withdraw(
      req.user.userId,
      amount,
      currency,
      bankDetails,
    );

    return res.status(200).json({
      status: "success",
      message: `Withdrawal of $${amount} submitted. Funds will be sent to your bank within 24-48 hours.`,
      data: transaction,
    });
  } catch (err) {
    if (err.message === "Minimum withdrawal amount is $5000") {
      return res.status(400).json({ status: "error", message: err.message });
    }
    if (err.message === "Insufficient balance") {
      return res.status(400).json({ status: "error", message: err.message });
    }
    console.error("Withdrawal error:", err);
    return res
      .status(500)
      .json({ status: "error", message: "Could not process withdrawal" });
  }
});

module.exports = router;

// Crash game cashout — credits wallet directly
router.post('/crash-cashout', authenticate, async (req, res) => {
  try {
    const { amount, multiplier, currency } = req.body
    if (!amount || amount <= 0) return res.status(400).json({ status: 'error', message: 'Invalid amount' })

    const payout = parseFloat((amount * multiplier).toFixed(2))

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const walletRes = await client.query(
        'SELECT id FROM wallets WHERE user_id = $1 AND currency = $2',
        [req.user.userId, currency || 'USD']
      )
      if (!walletRes.rows.length) throw new Error('Wallet not found')
      const walletId = walletRes.rows[0].id

      const { credit } = require('./wallet.service')
      await credit(client, walletId, payout, currency || 'USD', 'payout', null)
      await client.query('COMMIT')

      const updated = await pool.query(
        `SELECT COALESCE(SUM(CASE WHEN transaction_type IN ('deposit','payout','bonus') THEN amount
          WHEN transaction_type IN ('withdrawal','bet') THEN -amount ELSE 0 END), 0) as balance
         FROM transactions WHERE wallet_id = $1 AND status = 'completed'`,
        [walletId]
      )

      return res.status(200).json({
        status: 'success',
        data: { payout, balance: parseFloat(updated.rows[0].balance) }
      })
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }
  } catch (err) {
    console.error('Crash cashout error:', err)
    return res.status(500).json({ status: 'error', message: err.message || 'Cashout failed' })
  }
})

// Crash game bet debit
router.post('/crash-bet', authenticate, async (req, res) => {
  try {
    const { amount, currency } = req.body
    if (!amount || amount <= 0) return res.status(400).json({ status: 'error', message: 'Invalid amount' })

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const walletRes = await client.query(
        'SELECT id FROM wallets WHERE user_id = $1 AND currency = $2',
        [req.user.userId, currency || 'USD']
      )
      if (!walletRes.rows.length) throw new Error('Wallet not found')
      const walletId = walletRes.rows[0].id

      const { debit } = require('./wallet.service')
      await debit(client, walletId, amount, currency || 'USD', 'bet', null)
      await client.query('COMMIT')

      return res.status(200).json({ status: 'success', data: { debited: amount } })
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }
  } catch (err) {
    console.error('Crash bet error:', err)
    return res.status(500).json({ status: 'error', message: err.message || 'Bet failed' })
  }
})
