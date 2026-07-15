const express = require("express");
const router = express.Router();
const pool = require("../../config/db");
const { authenticate, authorizeAdmin } = require("../../middleware/auth");
const { notifyAdminNewUser } = require("../../config/notifications");
const nodemailer = require("nodemailer");
require("dotenv").config();

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
});

// Submit support ticket
router.post("/", async (req, res) => {
  try {
    const {
      name,
      email,
      category,
      subject,
      message,
      payment_reference,
      user_id,
    } = req.body;

    if (!name || !email || !category || !subject || !message) {
      return res
        .status(400)
        .json({ status: "error", message: "All fields are required" });
    }

    const result = await pool.query(
      `INSERT INTO support_tickets
         (user_id, name, email, category, subject, message, payment_reference)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [
        user_id || null,
        name,
        email,
        category,
        subject,
        message,
        payment_reference || null,
      ],
    );

    const ticket = result.rows[0];

    // Notify admins via socket
    if (global._io) {
      global._io.to("admins").emit("new_support_ticket", {
        id: ticket.id.slice(0, 8).toUpperCase(),
        name,
        email,
        category,
        subject,
        timestamp: new Date().toISOString(),
      });
    }

    // Email admin
    await transporter
      .sendMail({
        from: `"Nova Play Support" <${process.env.GMAIL_USER}>`,
        to: process.env.ADMIN_EMAIL,
        subject: `🎫 [${category.replace("_", " ").toUpperCase()}] ${subject}`,
        html: `
        <div style="font-family:Arial;max-width:600px;margin:0 auto;background:#0a0a1a;color:#fff;padding:30px;border-radius:12px;">
          <h1 style="color:#f0c040;margin:0 0 20px">NOVA PLAY — Support Ticket</h1>
          <table style="width:100%;border-collapse:collapse;">
            <tr><td style="color:#888;padding:8px 0;width:140px">Ticket ID:</td><td style="color:#f0c040;font-family:monospace">${ticket.id.slice(0, 8).toUpperCase()}</td></tr>
            <tr><td style="color:#888;padding:8px 0">From:</td><td style="color:#fff;font-weight:bold">${name} (${email})</td></tr>
            <tr><td style="color:#888;padding:8px 0">Category:</td><td style="color:#00d4ff;font-weight:bold">${category.replace(/_/g, " ").toUpperCase()}</td></tr>
            <tr><td style="color:#888;padding:8px 0">Subject:</td><td style="color:#fff">${subject}</td></tr>
            ${payment_reference ? `<tr><td style="color:#888;padding:8px 0">Reference:</td><td style="color:#f0c040;font-family:monospace">${payment_reference}</td></tr>` : ""}
          </table>
          <div style="background:#1a1a2e;border:1px solid #2a2a4a;border-radius:8px;padding:16px;margin:20px 0;">
            <p style="color:#888;margin:0 0 8px;font-size:12px">MESSAGE:</p>
            <p style="color:#ccc;margin:0;line-height:1.6">${message}</p>
          </div>
          <a href="${process.env.FRONTEND_URL}/admin" style="display:inline-block;background:linear-gradient(135deg,#f0c040,#c9a227);color:#000;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold;">
            View Admin Panel →
          </a>
        </div>
      `,
      })
      .catch(() => {});

    // Confirmation to user
    await transporter
      .sendMail({
        from: `"Nova Play Support" <${process.env.GMAIL_USER}>`,
        to: email,
        subject: `✅ Support ticket received — ${subject}`,
        html: `
        <div style="font-family:Arial;max-width:600px;margin:0 auto;background:#0a0a1a;color:#fff;padding:30px;border-radius:12px;">
          <h1 style="color:#f0c040">NOVA PLAY</h1>
          <h2 style="color:#00ff88">✅ We received your ticket</h2>
          <p style="color:#ccc">Hi ${name}, we've received your support request and will respond within 24 hours.</p>
          <div style="background:#1a1a2e;border:1px solid rgba(240,192,64,0.3);border-radius:8px;padding:16px;margin:20px 0;">
            <p style="color:#888;margin:0 0 4px;font-size:12px">TICKET REFERENCE</p>
            <p style="color:#f0c040;font-family:monospace;font-size:18px;font-weight:bold;margin:0">${ticket.id.slice(0, 8).toUpperCase()}</p>
          </div>
          <p style="color:#888;font-size:13px">Keep this reference for follow-ups. Our team will contact you at ${email}.</p>
        </div>
      `,
      })
      .catch(() => {});

    return res.status(201).json({
      status: "success",
      message: "Support ticket submitted. We will respond within 24 hours.",
      data: { ticket_id: ticket.id.slice(0, 8).toUpperCase() },
    });
  } catch (err) {
    console.error("Support ticket error:", err);
    return res
      .status(500)
      .json({ status: "error", message: "Could not submit ticket" });
  }
});

// Admin — get all tickets
router.get("/", authenticate, authorizeAdmin, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT * FROM support_tickets ORDER BY created_at DESC`,
    );
    return res.status(200).json({ status: "success", data: result.rows });
  } catch (err) {
    return res
      .status(500)
      .json({ status: "error", message: "Could not retrieve tickets" });
  }
});

// Admin — update ticket status
router.patch("/:id", authenticate, authorizeAdmin, async (req, res) => {
  try {
    const { status } = req.body;
    const result = await pool.query(
      `UPDATE support_tickets SET status=$1, updated_at=NOW() WHERE id=$2 RETURNING *`,
      [status, req.params.id],
    );
    return res.status(200).json({ status: "success", data: result.rows[0] });
  } catch (err) {
    return res
      .status(500)
      .json({ status: "error", message: "Could not update ticket" });
  }
});

module.exports = router;
