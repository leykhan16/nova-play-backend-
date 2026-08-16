const pool = require("../../config/db");

// Track failed login attempts in memory
const failedAttempts = new Map();
const LOCKOUT_THRESHOLD = 5;
const LOCKOUT_DURATION = 15 * 60 * 1000; // 15 minutes

const checkAccountLockout = async (req, res, next) => {
  const email = req.body.email?.toLowerCase();
  if (!email) return next();

  const key = `login:${email}`;
  const data = failedAttempts.get(key);

  if (data && data.count >= LOCKOUT_THRESHOLD) {
    const elapsed = Date.now() - data.lastAttempt;
    if (elapsed < LOCKOUT_DURATION) {
      const remaining = Math.ceil((LOCKOUT_DURATION - elapsed) / 60000);
      return res.status(429).json({
        status: "error",
        message: `Account temporarily locked. Try again in ${remaining} minute${remaining !== 1 ? "s" : ""}.`,
      });
    } else {
      failedAttempts.delete(key);
    }
  }
  next();
};

const recordFailedLogin = (email) => {
  const key = `login:${email?.toLowerCase()}`;
  const data = failedAttempts.get(key) || { count: 0, lastAttempt: 0 };
  failedAttempts.set(key, { count: data.count + 1, lastAttempt: Date.now() });
};

const clearFailedLogins = (email) => {
  failedAttempts.delete(`login:${email?.toLowerCase()}`);
};

// Detect suspicious betting patterns
const detectSuspiciousActivity = async (userId, betAmount, gameType) => {
  try {
    // Check for unusually high bet frequency in last minute
    const recentBets = await pool.query(
      `SELECT COUNT(*) as count, SUM(amount) as total
       FROM bets
       WHERE user_id = $1
       AND created_at > NOW() - INTERVAL '1 minute'`,
      [userId],
    );

    const { count, total } = recentBets.rows[0];

    const flags = [];

    if (parseInt(count) > 20) {
      flags.push(`High frequency: ${count} bets in 1 minute`);
    }

    if (parseFloat(total) > 100000) {
      flags.push(
        `High volume: $${parseFloat(total).toLocaleString()} in 1 minute`,
      );
    }

    if (parseFloat(betAmount) > 50000) {
      flags.push(
        `Large single bet: $${parseFloat(betAmount).toLocaleString()}`,
      );
    }

    if (flags.length > 0) {
      console.warn(
        `⚠️  Suspicious activity detected for user ${userId}:`,
        flags,
      );
      // In production: log to DB, alert admin via socket/email
    }

    return flags;
  } catch (err) {
    console.error("Activity monitor error:", err.message);
    return [];
  }
};

// Log security events to console (extend to DB in production)
const logSecurityEvent = (type, details) => {
  const timestamp = new Date().toISOString();
  console.log(`🔒 [${timestamp}] SECURITY EVENT: ${type}`, details);
};

// Sanitize request body — remove dangerous keys
const sanitizeBody = (req, res, next) => {
  if (req.body) {
    // Remove prototype pollution attempts
    delete req.body.__proto__;
    delete req.body.constructor;
    delete req.body.prototype;

    // Remove mongo-style operators if any
    const sanitize = (obj) => {
      if (typeof obj !== "object" || obj === null) return obj;
      for (const key of Object.keys(obj)) {
        if (key.startsWith("$")) {
          delete obj[key];
        } else {
          obj[key] = sanitize(obj[key]);
        }
      }
      return obj;
    };
    req.body = sanitize(req.body);
  }
  next();
};

// Check JWT not in blacklist (for logged out tokens)
const tokenBlacklist = new Set();

const blacklistToken = (token) => {
  tokenBlacklist.add(token);
  // Clean up old tokens after 1 hour
  setTimeout(() => tokenBlacklist.delete(token), 60 * 60 * 1000);
};

const isTokenBlacklisted = (token) => tokenBlacklist.has(token);

module.exports = {
  checkAccountLockout,
  recordFailedLogin,
  clearFailedLogins,
  detectSuspiciousActivity,
  logSecurityEvent,
  sanitizeBody,
  blacklistToken,
  isTokenBlacklisted,
};
