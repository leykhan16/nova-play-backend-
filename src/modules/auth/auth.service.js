const pool = require("../../config/db");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
require("dotenv").config();

const register = async ({ email, username, password }) => {
  const client = await pool.connect();

  try {
    // Check if email or username already exists
    const existing = await client.query(
      "SELECT id FROM users WHERE email = $1 OR username = $2",
      [email, username],
    );

    if (existing.rows.length > 0) {
      throw new Error("Email or username already taken");
    }

    // Hash the password — never store plain text
    const password_hash = await bcrypt.hash(password, 12);

    await client.query("BEGIN");

    // Insert user
    const userResult = await client.query(
      `INSERT INTO users (email, username, password_hash, role)
       VALUES ($1, $2, $3, 'user')
       RETURNING id, email, username, role, created_at`,
      [email, username, password_hash],
    );

    const user = userResult.rows[0];

    // Insert default USD wallet for new user
    const walletResult = await client.query(
      `INSERT INTO wallets (user_id, currency)
       VALUES ($1, 'USD')
       RETURNING id, currency`,
      [user.id],
    );

    await client.query("COMMIT");

    return {
      user,
      wallet: walletResult.rows[0],
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
};

const login = async ({ email, password }) => {
  // Find user by email
  const result = await pool.query("SELECT * FROM users WHERE email = $1", [
    email,
  ]);

  const user = result.rows[0];

  if (!user) {
    throw new Error("Invalid email or password");
  }

  // Compare password with hash
  const valid = await bcrypt.compare(password, user.password_hash);

  if (!valid) {
    throw new Error("Invalid email or password");
  }

  // Generate access token — short lived
  const accessToken = jwt.sign(
    { userId: user.id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: "15m" },
  );

  // Generate refresh token — long lived
  const refreshToken = jwt.sign(
    { userId: user.id },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: "7d" },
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

module.exports = { register, login };
