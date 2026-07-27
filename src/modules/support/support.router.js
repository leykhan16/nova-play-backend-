const express = require("express");
const router = express.Router();
const ctrl = require("./support.controller");
const { authenticate, authorizeAdmin } = require("../../middleware/auth");

// User routes
router.post("/", authenticate, ctrl.createTicket);
router.get("/my-tickets", authenticate, ctrl.getUserTickets);
router.get("/:id", authenticate, ctrl.getTicket);
router.post("/:id/reply", authenticate, ctrl.replyToTicket);

// Prize delivery
router.post("/prize-delivery", authenticate, ctrl.submitPrizeDelivery);

// Admin routes
router.get("/", authenticate, authorizeAdmin, ctrl.getAllTickets);
router.put(
  "/:id/status",
  authenticate,
  authorizeAdmin,
  ctrl.updateTicketStatus,
);
router.get(
  "/prize-deliveries",
  authenticate,
  authorizeAdmin,
  ctrl.getPrizeDeliveries,
);
router.put(
  "/prize-deliveries/:id",
  authenticate,
  authorizeAdmin,
  ctrl.updateDeliveryStatus,
);

module.exports = router;
