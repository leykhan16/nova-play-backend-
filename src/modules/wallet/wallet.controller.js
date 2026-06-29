const walletService = require("./wallet.service");

const getWallet = async (req, res) => {
  try {
    const wallet = await walletService.getWallet(req.user.userId);

    return res.status(200).json({
      status: "success",
      data: wallet,
    });
  } catch (err) {
    console.error("Get wallet error:", err);
    return res.status(500).json({
      status: "error",
      message: "Could not retrieve wallet",
    });
  }
};

const getTransactions = async (req, res) => {
  try {
    const transactions = await walletService.getTransactions(req.user.userId);

    return res.status(200).json({
      status: "success",
      data: transactions,
    });
  } catch (err) {
    console.error("Get transactions error:", err);
    return res.status(500).json({
      status: "error",
      message: "Could not retrieve transactions",
    });
  }
};

module.exports = { getWallet, getTransactions };
