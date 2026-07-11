const paymentsService = require("./payments.service");

const initiatePayment = async (req, res) => {
  try {
    const { amount, currency, payment_method } = req.body;
    const io = req.app.get("io");

    if (!amount || !payment_method) {
      return res.status(400).json({
        status: "error",
        message: "Amount and payment method are required",
      });
    }

    if (amount <= 0) {
      return res.status(400).json({
        status: "error",
        message: "Amount must be greater than zero",
      });
    }

    const result = await paymentsService.initiatePayment(
      req.user.userId,
      { amount, currency, payment_method },
      io,
    );

    return res.status(201).json({
      status: "success",
      message: result.message,
      data: result.payment,
    });
  } catch (err) {
  if (err.message === "Minimum deposit amount is $100") {
    return res.status(400).json({
      status: "error",
      message: err.message,
    });
  }

  console.error("Initiate payment error:", err);
  return res.status(500).json({
    status: "error",
    message: "Could not initiate payment",
  });
}
};

const sendPaymentDetails = async (req, res) => {
  try {
    const { paymentId } = req.params;
    const { details } = req.body;
    const io = req.app.get("io");

    if (!details) {
      return res.status(400).json({
        status: "error",
        message: "Payment details are required",
      });
    }

    const payment = await paymentsService.sendPaymentDetails(
      req.user.userId,
      paymentId,
      details,
      io,
    );

    return res.status(200).json({
      status: "success",
      message: "Payment details sent to user.",
      data: payment,
    });
  } catch (err) {
    if (err.message === "Payment not found or already processed") {
      return res.status(404).json({
        status: "error",
        message: err.message,
      });
    }

    console.error("Send payment details error:", err);
    return res.status(500).json({
      status: "error",
      message: "Could not send payment details",
    });
  }
};

const confirmPaymentSent = async (req, res) => {
  try {
    const { paymentId } = req.params;
    const io = req.app.get("io");

    const payment = await paymentsService.confirmPaymentSent(
      req.user.userId,
      paymentId,
      io,
    );

    return res.status(200).json({
      status: "success",
      message: "Payment confirmation received. An admin will verify shortly.",
      data: payment,
    });
  } catch (err) {
    if (err.message === "Payment not found or already processed") {
      return res.status(404).json({
        status: "error",
        message: err.message,
      });
    }

    console.error("Confirm payment error:", err);
    return res.status(500).json({
      status: "error",
      message: "Could not confirm payment",
    });
  }
};

const getUserPayments = async (req, res) => {
  try {
    const payments = await paymentsService.getUserPayments(req.user.userId);

    return res.status(200).json({
      status: "success",
      data: payments,
    });
  } catch (err) {
    console.error("Get payments error:", err);
    return res.status(500).json({
      status: "error",
      message: "Could not retrieve payments",
    });
  }
};

const getPendingPayments = async (req, res) => {
  try {
    const payments = await paymentsService.getPendingPayments();

    return res.status(200).json({
      status: "success",
      data: payments,
    });
  } catch (err) {
    console.error("Get pending payments error:", err);
    return res.status(500).json({
      status: "error",
      message: "Could not retrieve pending payments",
    });
  }
};

const approvePayment = async (req, res) => {
  try {
    const { paymentId } = req.params;
    const io = req.app.get("io");

    const payment = await paymentsService.approvePayment(
      req.user.userId,
      paymentId,
      io,
    );

    return res.status(200).json({
      status: "success",
      message: "Payment approved and wallet credited.",
      data: payment,
    });
  } catch (err) {
    if (err.message === "Payment not found or already processed") {
      return res.status(404).json({
        status: "error",
        message: err.message,
      });
    }

    console.error("Approve payment error:", err);
    return res.status(500).json({
      status: "error",
      message: "Could not approve payment",
    });
  }
};

const rejectPayment = async (req, res) => {
  try {
    const { paymentId } = req.params;
    const { notes } = req.body;
    const io = req.app.get("io");

    const payment = await paymentsService.rejectPayment(
      req.user.userId,
      paymentId,
      notes,
      io,
    );

    return res.status(200).json({
      status: "success",
      message: "Payment rejected.",
      data: payment,
    });
  } catch (err) {
    if (err.message === "Payment not found or already processed") {
      return res.status(404).json({
        status: "error",
        message: err.message,
      });
    }

    console.error("Reject payment error:", err);
    return res.status(500).json({
      status: "error",
      message: "Could not reject payment",
    });
  }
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
