const pool = require("../../config/db");
const { sendOTPEmail } = require("../../config/mailer");
const crypto = require("crypto");

// Generate 6 digit OTP
const generateOTP = () => {
  return Math.floor(100000 + Math.random() * 900000).toString();
};

// Send OTP to user email
const sendOTP = async (userId, email, username) => {
  const otp = generateOTP();
  const expiresAt = new Date(Date.now() + 60 * 1000); // 10 minutes

  // Invalidate any existing OTPs for this user
  await pool.query(
    `UPDATE otps SET used = true WHERE user_id = $1 AND used = false`,
    [userId],
  );

  // Store new OTP
  await pool.query(
    `INSERT INTO otps (user_id, otp, expires_at)
     VALUES ($1, $2, $3)`,
    [userId, otp, expiresAt],
  );

  // Send email
  await sendOTPEmail(email, username, otp);

  return true;
};

// Verify OTP
const verifyOTP = async (userId, otp) => {
  const result = await pool.query(
    `SELECT * FROM otps
     WHERE user_id = $1 
     AND otp = $2 
     AND used = false 
     AND expires_at > NOW()
     ORDER BY created_at DESC
     LIMIT 1`,
    [userId, otp],
  );

  if (result.rows.length === 0) {
    throw new Error("Invalid or expired OTP");
  }

  // Mark OTP as used
  await pool.query(`UPDATE otps SET used = true WHERE id = $1`, [
    result.rows[0].id,
  ]);

  // Mark user as verified
  await pool.query(`UPDATE users SET verified = true WHERE id = $1`, [userId]);

  return true;
};

module.exports = { sendOTP, verifyOTP };
