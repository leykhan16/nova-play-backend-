const pool = require('../../config/db')
const { sendOTPEmail } = require('../../config/mailer')
const crypto = require('crypto')

const generateOTP = () => Math.floor(100000 + Math.random() * 900000).toString()

const sendOTP = async (userId, email, username) => {
  const otp = generateOTP()
  const expiresAt = new Date(Date.now() + 60 * 1000)

  await pool.query(
    `UPDATE otps SET used = true WHERE user_id = $1 AND used = false`,
    [userId]
  )

  await pool.query(
    `INSERT INTO otps (user_id, otp, expires_at) VALUES ($1, $2, $3)`,
    [userId, otp, expiresAt]
  )

  // Non-blocking — email failure won't break registration
  sendOTPEmail(email, username, otp).catch(err => {
    console.error('OTP email failed (non-fatal):', err.message)
  })

  return { success: true, otp }
}

const verifyOTP = async (userId, otp) => {
  const result = await pool.query(
    `SELECT * FROM otps
     WHERE user_id = $1 AND otp = $2 AND used = false AND expires_at > NOW()
     ORDER BY created_at DESC LIMIT 1`,
    [userId, otp]
  )

  if (result.rows.length === 0) throw new Error('Invalid or expired OTP')

  await pool.query(`UPDATE otps SET used = true WHERE id = $1`, [result.rows[0].id])
  await pool.query(`UPDATE users SET verified = true WHERE id = $1`, [userId])

  return true
}

module.exports = { sendOTP, verifyOTP }
