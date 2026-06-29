const express = require("express");
const router = express.Router();
const walletController = require("./wallet.controller");
const { authenticate } = require("../../middleware/auth");

router.get("/", authenticate, walletController.getWallet);
router.get("/transactions", authenticate, walletController.getTransactions);

module.exports = router;
