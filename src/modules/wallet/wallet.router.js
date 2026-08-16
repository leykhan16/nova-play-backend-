const express = require("express");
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
