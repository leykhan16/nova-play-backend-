const pool = require("../../config/db");
const crypto = require("crypto");

// Super admin generates an invite code
const generateInvite = async (createdBy) => {
  const code = "NOVA-" + crypto.randomBytes(6).toString("hex").toUpperCase();
  const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000); // 48 hours

  const result = await pool.query(
    `INSERT INTO admin_invites (code, created_by, expires_at)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [code, createdBy, expiresAt],
  );

  return result.rows[0];
};

// Get all invites — super admin only
const getInvites = async () => {
  const result = await pool.query(
    `SELECT i.*, 
      u1.username as created_by_username,
      u2.username as used_by_username
     FROM admin_invites i
     LEFT JOIN users u1 ON i.created_by = u1.id
     LEFT JOIN users u2 ON i.used_by = u2.id
     ORDER BY i.created_at DESC`,
  );
  return result.rows;
};

// Validate invite code
const validateInvite = async (code) => {
  const result = await pool.query(
    `SELECT * FROM admin_invites
     WHERE code = $1 AND used_by IS NULL AND expires_at > NOW()`,
    [code],
  );

  if (result.rows.length === 0) {
    throw new Error("Invalid or expired invite code");
  }

  return result.rows[0];
};

// Mark invite as used
const useInvite = async (code, userId) => {
  await pool.query(
    `UPDATE admin_invites 
     SET used_by = $1, used_at = NOW()
     WHERE code = $2`,
    [userId, code],
  );
};

module.exports = { generateInvite, getInvites, validateInvite, useInvite };
