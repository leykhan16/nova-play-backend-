const nodemailer = require("nodemailer");
require("dotenv").config();

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.GMAIL_USER,
    pass: process.env.GMAIL_APP_PASSWORD,
  },
});

const sendOTPEmail = async (email, username, otp) => {
  const mailOptions = {
    from: `"Nova Play" <${process.env.GMAIL_USER}>`,
    to: email,
    subject: "Your Nova Play Verification Code",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #0a0a0f; color: #ffffff; padding: 40px; border-radius: 12px;">
        <div style="text-align: center; margin-bottom: 30px;">
          <h1 style="color: #f0c040; font-size: 32px; margin: 0;">NOVA PLAY</h1>
          <p style="color: #888; margin: 5px 0;">Premium Gaming Platform</p>
        </div>
        <h2 style="color: #ffffff;">Hi ${username},</h2>
        <p style="color: #ccc; line-height: 1.6;">
          Welcome to Nova Play! Use the verification code below to activate your account.
        </p>
        <div style="background: #1a1a2e; border: 2px solid #f0c040; border-radius: 8px; padding: 30px; text-align: center; margin: 30px 0;">
          <p style="color: #888; margin: 0 0 10px;">Your verification code</p>
          <h1 style="color: #f0c040; font-size: 48px; letter-spacing: 12px; margin: 0;">${otp}</h1>
          <p style="color: #888; margin: 10px 0 0;">Expires in 60 seconds</p>
        </div>
        <p style="color: #666; font-size: 12px; text-align: center;">
          If you didn't create a Nova Play account, ignore this email.
        </p>
      </div>
    `,
  };

  await transporter.sendMail(mailOptions);
};

module.exports = { sendOTPEmail };
