const nodemailer = require("nodemailer");
require("dotenv").config();

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.GMAIL_USER,
    pass: process.env.GMAIL_APP_PASSWORD,
  },
});

const sendEmail = async (to, subject, html) => {
  try {
    await transporter.sendMail({
      from: `"Nova Play" <${process.env.GMAIL_USER}>`,
      to,
      subject,
      html,
    });
  } catch (err) {
    console.error("Email notification error:", err.message);
  }
};

const baseTemplate = (content) => `
  <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #0a0a1a; color: #ffffff; padding: 40px; border-radius: 12px;">
    <div style="text-align: center; margin-bottom: 24px;">
      <h1 style="color: #f0c040; font-size: 28px; margin: 0; letter-spacing: 3px;">NOVA PLAY</h1>
    </div>
    ${content}
    <div style="margin-top: 32px; padding-top: 16px; border-top: 1px solid #2a2a4a; text-align: center;">
      <p style="color: #666; font-size: 12px;">Nova Play · Play Responsibly · 18+</p>
    </div>
  </div>
`;

const notifyAdminPaymentInitiated = async (
  username,
  email,
  amount,
  method,
  reference,
) => {
  const html = baseTemplate(`
    <h2 style="color: #f0c040;">💰 New Payment Request</h2>
    <p style="color: #ccc;">A user has initiated a payment and is waiting for your details.</p>
    <div style="background: #1a1a2e; border: 1px solid #2a2a4a; border-radius: 8px; padding: 20px; margin: 20px 0;">
      <table style="width: 100%; color: #ccc; font-size: 14px;">
        <tr><td style="padding: 6px 0; color: #888;">User:</td><td style="color: #fff; font-weight: bold;">${username} (${email})</td></tr>
        <tr><td style="padding: 6px 0; color: #888;">Amount:</td><td style="color: #f0c040; font-weight: bold; font-size: 18px;">$${amount}</td></tr>
        <tr><td style="padding: 6px 0; color: #888;">Method:</td><td style="color: #fff;">${method.replace("_", " ").toUpperCase()}</td></tr>
        <tr><td style="padding: 6px 0; color: #888;">Reference:</td><td style="color: #f0c040; font-family: monospace; font-size: 12px;">${reference}</td></tr>
      </table>
    </div>
    <a href="${process.env.FRONTEND_URL || "http://localhost:5174"}/admin" style="display:inline-block;background:linear-gradient(135deg,#f0c040,#c9a227);color:#000;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold;margin-top:16px;">Open Admin Panel →</a>
  `);
  await sendEmail(
    process.env.ADMIN_EMAIL,
    `💰 New Payment Request — $${amount} from ${username}`,
    html,
  );
};

const notifyAdminPaymentConfirming = async (
  username,
  amount,
  method,
  reference,
) => {
  const html = baseTemplate(`
    <h2 style="color: #00ff88;">✅ Payment Sent — Action Required</h2>
    <p style="color: #ccc;">${username} says they have sent the payment. Please verify and approve or reject.</p>
    <div style="background: #1a1a2e; border: 1px solid #00ff8840; border-radius: 8px; padding: 20px; margin: 20px 0;">
      <table style="width: 100%; color: #ccc; font-size: 14px;">
        <tr><td style="padding: 6px 0; color: #888;">User:</td><td style="color: #fff; font-weight: bold;">${username}</td></tr>
        <tr><td style="padding: 6px 0; color: #888;">Amount:</td><td style="color: #00ff88; font-weight: bold; font-size: 18px;">$${amount}</td></tr>
        <tr><td style="padding: 6px 0; color: #888;">Method:</td><td style="color: #fff;">${method.replace("_", " ").toUpperCase()}</td></tr>
        <tr><td style="padding: 6px 0; color: #888;">Reference:</td><td style="color: #f0c040; font-family: monospace; font-size: 12px;">${reference}</td></tr>
      </table>
    </div>
    <a href="${process.env.FRONTEND_URL || "http://localhost:5174"}/admin" style="display:inline-block;background:linear-gradient(135deg,#00ff88,#00cc66);color:#000;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold;margin-top:16px;">Verify Payment →</a>
  `);
  await sendEmail(
    process.env.ADMIN_EMAIL,
    `✅ Payment Sent — ${username} needs verification ($${amount})`,
    html,
  );
};

const notifyAdminNewUser = async (username, email) => {
  const html = baseTemplate(`
    <h2 style="color: #00d4ff;">👤 New User Registered</h2>
    <div style="background: #1a1a2e; border: 1px solid #2a2a4a; border-radius: 8px; padding: 20px; margin: 20px 0;">
      <table style="width: 100%; color: #ccc; font-size: 14px;">
        <tr><td style="padding: 6px 0; color: #888;">Username:</td><td style="color: #fff; font-weight: bold;">${username}</td></tr>
        <tr><td style="padding: 6px 0; color: #888;">Email:</td><td style="color: #fff;">${email}</td></tr>
        <tr><td style="padding: 6px 0; color: #888;">Time:</td><td style="color: #fff;">${new Date().toLocaleString()}</td></tr>
      </table>
    </div>
  `);
  await sendEmail(
    process.env.ADMIN_EMAIL,
    `👤 New User — ${username} just registered`,
    html,
  );
};

const notifyAdminBigWin = async (username, amount, game) => {
  const html = baseTemplate(`
    <h2 style="color: #c084fc;">🏆 Big Win Alert!</h2>
    <div style="background: #1a1a2e; border: 1px solid #c084fc40; border-radius: 8px; padding: 20px; margin: 20px 0; text-align: center;">
      <p style="color: #888; margin: 0 0 8px;">Amount Won</p>
      <p style="color: #c084fc; font-size: 36px; font-weight: 900; margin: 0;">$${parseFloat(amount).toLocaleString()}</p>
      <p style="color: #888; margin: 8px 0 0;">by ${username} on ${game}</p>
    </div>
  `);
  await sendEmail(
    process.env.ADMIN_EMAIL,
    `🏆 Big Win Alert — ${username} won $${amount} on ${game}`,
    html,
  );
};

const notifyUserPaymentApproved = async (email, username, amount) => {
  const html = baseTemplate(`
    <h2 style="color: #00ff88;">🎉 Payment Approved!</h2>
    <p style="color: #ccc;">Hi ${username}, your payment has been verified and your wallet has been credited.</p>
    <div style="background: #1a1a2e; border: 2px solid #00ff8840; border-radius: 8px; padding: 30px; margin: 20px 0; text-align: center;">
      <p style="color: #888; margin: 0 0 8px;">Amount Credited</p>
      <p style="color: #00ff88; font-size: 40px; font-weight: 900; margin: 0;">$${parseFloat(amount).toLocaleString()}</p>
    </div>
    <a href="${process.env.FRONTEND_URL || "http://localhost:5174"}/lobby" style="display:inline-block;background:linear-gradient(135deg,#f0c040,#c9a227);color:#000;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold;margin-top:16px;">Play Now →</a>
  `);
  await sendEmail(email, `🎉 Your $${amount} deposit has been approved!`, html);
};

const notifyUserPaymentRejected = async (email, username, amount, notes) => {
  const html = baseTemplate(`
    <h2 style="color: #ff4444;">❌ Payment Rejected</h2>
    <p style="color: #ccc;">Hi ${username}, unfortunately your payment could not be verified.</p>
    <div style="background: #1a1a2e; border: 1px solid #ff444440; border-radius: 8px; padding: 20px; margin: 20px 0;">
      <table style="width: 100%; color: #ccc; font-size: 14px;">
        <tr><td style="padding: 6px 0; color: #888;">Amount:</td><td style="color: #fff;">$${amount}</td></tr>
        <tr><td style="padding: 6px 0; color: #888;">Reason:</td><td style="color: #ff4444;">${notes || "Payment could not be verified"}</td></tr>
      </table>
    </div>
    <p style="color: #ccc;">Please contact support or try again with a new payment.</p>
  `);
  await sendEmail(email, `❌ Payment rejected — $${amount}`, html);
};

const notifyUserPaymentDetails = async (
  email,
  username,
  amount,
  method,
  details,
) => {
  const detailsHtml = Object.entries(details)
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 0;color:#888;">${k.replace(/_/g, " ").toUpperCase()}:</td><td style="color:#fff;font-weight:bold;">${v}</td></tr>`,
    )
    .join("");
  const html = baseTemplate(`
    <h2 style="color: #00d4ff;">📋 Payment Details Ready</h2>
    <p style="color: #ccc;">Hi ${username}, an admin has sent you payment details for your $${amount} deposit.</p>
    <div style="background: #1a1a2e; border: 2px solid #00d4ff40; border-radius: 8px; padding: 20px; margin: 20px 0;">
      <p style="color: #00d4ff; font-weight: bold; margin: 0 0 12px;">Send $${amount} via ${method.replace("_", " ").toUpperCase()} to:</p>
      <table style="width:100%;color:#ccc;font-size:14px;">${detailsHtml}</table>
    </div>
    <p style="color: #f0c040; font-weight: bold;">⚠️ After sending, click "I Have Sent the Payment" on the wallet page.</p>
    <a href="${process.env.FRONTEND_URL || "http://localhost:5174"}/wallet" style="display:inline-block;background:linear-gradient(135deg,#f0c040,#c9a227);color:#000;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold;margin-top:16px;">Go to Wallet →</a>
  `);
  await sendEmail(
    email,
    `📋 Payment Details Ready — Send $${amount} now`,
    html,
  );
};

const notifyAdminJackpot = async (
  username,
  userId,
  prizeName,
  prizeValue,
  gameType,
  gameId,
) => {
  const html = baseTemplate(`
    <h2 style="color:#c084fc;">🏆 JACKPOT WIN ALERT!</h2>
    <p style="color:#ccc;">A player has won a physical prize jackpot. Immediate action required.</p>
    <div style="background:#1a0a2e;border:2px solid #c084fc;border-radius:12px;padding:24px;margin:20px 0;text-align:center;">
      <p style="color:#888;margin:0 0 8px;font-size:13px">PRIZE WON</p>
      <h2 style="color:#c084fc;font-size:28px;margin:0 0 8px">${prizeName}</h2>
      <p style="color:#00ff88;font-size:22px;font-weight:bold;margin:0">Valued at $${Number(prizeValue).toLocaleString()}</p>
    </div>
    <table style="width:100%;color:#ccc;font-size:14px;margin:16px 0;">
      <tr><td style="color:#888;padding:8px 0">Player:</td><td style="color:#fff;font-weight:bold">${username}</td></tr>
      <tr><td style="color:#888;padding:8px 0">User ID:</td><td style="color:#f0c040;font-family:monospace">${userId}</td></tr>
      <tr><td style="color:#888;padding:8px 0">Game:</td><td style="color:#fff">${gameType}</td></tr>
      <tr><td style="color:#888;padding:8px 0">Game ID:</td><td style="color:#f0c040;font-family:monospace">${gameId}</td></tr>
      <tr><td style="color:#888;padding:8px 0">Time:</td><td style="color:#fff">${new Date().toLocaleString()}</td></tr>
    </table>
    <div style="background:rgba(255,68,68,0.1);border:1px solid rgba(255,68,68,0.3);border-radius:8px;padding:16px;margin:16px 0;">
      <p style="color:#ff8888;margin:0;font-weight:bold">⚠️ ACTION REQUIRED: Contact the player immediately to arrange prize delivery.</p>
    </div>
    <a href="${process.env.FRONTEND_URL || "http://localhost:5174"}/admin" style="display:inline-block;background:linear-gradient(135deg,#c084fc,#9333ea);color:#fff;padding:14px 28px;border-radius:8px;text-decoration:none;font-weight:bold;margin-top:8px;">
      Open Admin Panel →
    </a>
  `);
  await sendEmail(
    process.env.ADMIN_EMAIL,
    `🏆 JACKPOT! ${username} won ${prizeName} on ${gameType}`,
    html,
  );
};

module.exports = {
  // ... existing exports
  notifyAdminJackpot,
};

module.exports = {
  notifyAdminPaymentInitiated,
  notifyAdminPaymentConfirming,
  notifyAdminNewUser,
  notifyAdminBigWin,
  notifyUserPaymentApproved,
  notifyUserPaymentRejected,
  notifyUserPaymentDetails,
};
