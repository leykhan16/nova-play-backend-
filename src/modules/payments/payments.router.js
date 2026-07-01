const express = require("express");
const router = express.Router();
const paymentsController = require("./payments.controller");
const { authenticate, authorizeAdmin } = require("../../middleware/auth");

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
