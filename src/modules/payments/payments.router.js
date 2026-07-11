const express = require("express");
const router = express.Router();
const paymentsController = require("./payments.controller");
const { authenticate, authorizeAdmin } = require("../../middleware/auth");
const upload = require("../../middleware/upload");
const { uploadGiftCard } = require("../../config/cloudinary");

// Gift card submission with image upload
router.post(
  "/gift-card",
  authenticate,
  upload.single("image"),
  async (req, res) => {
    try {
      const {
        amount,
        card_type,
        card_number,
        card_pin,
        currency,
        manual_details,
      } = req.body;
      const io = req.app.get("io");

      if (!amount || !card_type) {
        return res.status(400).json({
          status: "error",
          message: "Amount and card type are required",
        });
      }

      // Get wallet
      const walletResult = await pool.query(
        "SELECT id FROM wallets WHERE user_id = $1 AND currency = $2",
        [req.user.userId, currency || "USD"],
      );

      if (walletResult.rows.length === 0) {
        return res
          .status(404)
          .json({ status: "error", message: "Wallet not found" });
      }

      const payment_reference = `NP-GC-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

      // Upload image if provided
      let imageUrl = null;
      if (req.file) {
        imageUrl = await uploadGiftCard(req.file.buffer, req.file.originalname);
      }

      const giftCardDetails = {
        card_type,
        card_number: card_number || null,
        card_pin: card_pin || null,
        manual_details: manual_details || null,
      };

      // Create payment record
      const result = await pool.query(
        `INSERT INTO payments 
        (user_id, wallet_id, amount, currency, payment_method, status, payment_reference, gift_card_details, gift_card_image_url)
       VALUES ($1, $2, $3, $4, 'gift_card', 'confirming', $5, $6, $7)
       RETURNING *`,
        [
          req.user.userId,
          walletResult.rows[0].id,
          amount,
          currency || "USD",
          payment_reference,
          JSON.stringify(giftCardDetails),
          imageUrl,
        ],
      );

      const payment = result.rows[0];

      // Get user info
      const userResult = await pool.query(
        "SELECT username, email FROM users WHERE id = $1",
        [req.user.userId],
      );
      const user = userResult.rows[0];

      // Notify admin immediately — gift cards go straight to confirming
      io.to("admins").emit("gift_card_submitted", {
        payment_id: payment.id,
        username: user.username,
        email: user.email,
        amount: payment.amount,
        currency: payment.currency,
        card_type,
        reference: payment_reference,
        has_image: !!imageUrl,
        image_url: imageUrl,
        timestamp: new Date().toISOString(),
      });

      // Email admin
      const {
        notifyAdminPaymentConfirming,
      } = require("../../config/notifications");
      notifyAdminPaymentConfirming(
        user.username,
        amount,
        `gift_card (${card_type})`,
        payment_reference,
      ).catch(() => {});

      return res.status(201).json({
        status: "success",
        message:
          "Gift card submitted successfully. Admin will verify and credit your wallet.",
        data: payment,
      });
    } catch (err) {
      console.error("Gift card error:", err);
      return res
        .status(500)
        .json({ status: "error", message: "Could not submit gift card" });
    }
  },
);
// User routes
router.post("/initiate", authenticate, paymentsController.initiatePayment);
router.post(
  "/:paymentId/confirm-sent",
  authenticate,
  paymentsController.confirmPaymentSent,
);
router.get("/", authenticate, paymentsController.getUserPayments);

// Admin routes
router.get(
  "/pending",
  authenticate,
  authorizeAdmin,
  paymentsController.getPendingPayments,
);
router.post(
  "/:paymentId/send-details",
  authenticate,
  authorizeAdmin,
  paymentsController.sendPaymentDetails,
);
router.post(
  "/:paymentId/approve",
  authenticate,
  authorizeAdmin,
  paymentsController.approvePayment,
);
router.post(
  "/:paymentId/reject",
  authenticate,
  authorizeAdmin,
  paymentsController.rejectPayment,
);

module.exports = router;
