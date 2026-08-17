const pool = require("../../config/db");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { sendOTP } = require("./otp.service");
const { validateInvite, useInvite } = require("./invite.service");
const { notifyAdminNewUser } = require("../../config/notifications");
require("dotenv").config();
const {
  recordFailedLogin,
  clearFailedLogins,
} = require("../../middleware/security/activityMonitor");

const register = async ({ email, username, password }) => {
  const client = await pool.connect();

  try {
    const existing = await client.query(
      "SELECT id FROM users WHERE email = $1 OR username = $2",
      [email, username],
    );

    if (existing.rows.length > 0) {
      throw new Error("Email or username already taken");
    }

    const password_hash = await bcrypt.hash(password, 12);

    await client.query("BEGIN");

    const userResult = await client.query(
      `INSERT INTO users (email, username, password_hash, role, verified)
       VALUES ($1, $2, $3, 'user', ${process.env.NODE_ENV === 'production' ? 'true' : 'false'})
       RETURNING id, email, username, role, verified, created_at`,
      [email, username, password_hash],
    );

    const user = userResult.rows[0];

    const walletResult = await client.query(
      `INSERT INTO wallets (user_id, currency)
       VALUES ($1, 'USD')
       RETURNING id, currency`,
      [user.id],
    );

    await client.query("COMMIT");

    // Send OTP only in development (SMTP blocked on Render free tier)
    if (process.env.NODE_ENV !== 'production') {
      await sendOTP(user.id, email, username)
    }

    // Notify admin of new registration
    notifyAdminNewUser(username, email).catch(() => {});

    return {
      user,
      wallet: walletResult.rows[0],
      message:
        process.env.NODE_ENV === 'production'
        ? "Account created successfully! You can now log in."
        : "Account created. Please check your email for your verification code.",
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
};

const registerAdmin = async ({ email, username, password, inviteCode }) => {
  const client = await pool.connect();

  try {
    // Validate invite code first — before doing anything else
    await validateInvite(inviteCode);

    const existing = await client.query(
      "SELECT id FROM users WHERE email = $1 OR username = $2",
      [email, username],
    );

    if (existing.rows.length > 0) {
      throw new Error("Email or username already taken");
    }

    const password_hash = await bcrypt.hash(password, 12);

    await client.query("BEGIN");

    // Admin accounts are auto-verified — no OTP needed
    const userResult = await client.query(
      `INSERT INTO users (email, username, password_hash, role, verified)
       VALUES ($1, $2, $3, 'admin', true)
       RETURNING id, email, username, role, created_at`,
      [email, username, password_hash],
    );

    const user = userResult.rows[0];

    // Create wallet
    await client.query(
      `INSERT INTO wallets (user_id, currency) VALUES ($1, 'USD')`,
      [user.id],
    );

    // Consume the invite code
    await useInvite(inviteCode, user.id);

    await client.query("COMMIT");

    // Notify super admin
    notifyAdminNewUser(username, email).catch(() => {});

    return user;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
};

const login = async ({ email, password }) => {
  const result = await pool.query("SELECT * FROM users WHERE email = $1", [
    email,
  ]);

  const user = result.rows[0];

  if (!user) throw new Error("Invalid email or password");

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) throw new Error("Invalid email or password");

  if (!user.verified && process.env.NODE_ENV !== 'production')
    throw new Error("Please verify your email before logging in");

  clearFailedLogins(email); // Reset on success

  const accessToken = jwt.sign(
    { userId: user.id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: "1h" },
  );

  const refreshToken = jwt.sign(
    { userId: user.id },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: "7d" },
  );

  await pool.query(
    `INSERT INTO refresh_tokens (user_id, token, expires_at)
     VALUES ($1, $2, NOW() + INTERVAL '7 days')`,
    [user.id, refreshToken],
  );

  return {
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      email: user.email,
      username: user.username,
      role: user.role,
    },
  };
};

const refreshAccessToken = async (refreshToken) => {
  if (!refreshToken) throw new Error("Refresh token required");

  let decoded;
  try {
    decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
  } catch (err) {
    throw new Error("Invalid refresh token");
  }

  const result = await pool.query(
    `SELECT * FROM refresh_tokens
     WHERE token = $1 AND revoked = false AND expires_at > NOW()`,
    [refreshToken],
  );

  if (result.rows.length === 0)
    throw new Error("Refresh token revoked or expired");

  await pool.query(
    `UPDATE refresh_tokens SET revoked = true WHERE token = $1`,
    [refreshToken],
  );

  const userResult = await pool.query(
    "SELECT id, email, username, role FROM users WHERE id = $1",
    [decoded.userId],
  );

  const user = userResult.rows[0];

  const newAccessToken = jwt.sign(
    { userId: user.id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: "1h" },
  );

  const newRefreshToken = jwt.sign(
    { userId: user.id },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: "7d" },
  );

  await pool.query(
    `INSERT INTO refresh_tokens (user_id, token, expires_at)
     VALUES ($1, $2, NOW() + INTERVAL '7 days')`,
    [user.id, newRefreshToken],
  );

  return { accessToken: newAccessToken, refreshToken: newRefreshToken, user };
};

const logout = async (refreshToken) => {
  if (!refreshToken) throw new Error("Refresh token required");
  await pool.query(
    `UPDATE refresh_tokens SET revoked = true WHERE token = $1`,
    [refreshToken],
  );
  return true;
};

module.exports = { register, registerAdmin, login, refreshAccessToken, logout };
