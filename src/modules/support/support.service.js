const pool = require("../../config/db");
const { notifyAdminNewUser } = require("../../config/notifications");

const generateTicketNumber = () => {
  const prefix = "NP-TKT";
  const num = Math.floor(Math.random() * 900000) + 100000;
  return `${prefix}-${num}`;
};

// User creates a ticket
const createTicket = async (userId, data) => {
  const {
    full_name,
    email,
    account_id,
    transaction_type,
    game_played,
    amount,
    subject,
    message,
    priority,
  } = data;

  const ticket_number = generateTicketNumber();

  const result = await pool.query(
    `INSERT INTO support_tickets
       (user_id, ticket_number, full_name, email, account_id,
        transaction_type, game_played, amount, subject, message, priority)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     RETURNING *`,
    [
      userId,
      ticket_number,
      full_name,
      email,
      account_id,
      transaction_type,
      game_played,
      amount || null,
      subject,
      message,
      priority || "normal",
    ],
  );

  const ticket = result.rows[0];

  // Notify admin via email
  try {
    const nodemailer = require("nodemailer");
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.GMAIL_USER,
        pass: process.env.GMAIL_APP_PASSWORD,
      },
    });
    await transporter.sendMail({
      from: `"Nova Play" <${process.env.GMAIL_USER}>`,
      to: process.env.ADMIN_EMAIL,
      subject: `🎫 New Support Ticket ${ticket_number} — ${subject}`,
      html: `
        <div style="font-family:Arial;max-width:600px;background:#0a0a1a;color:#fff;padding:40px;border-radius:12px">
          <h1 style="color:#f0c040">NOVA PLAY — Support Ticket</h1>
          <h2 style="color:#00d4ff">${ticket_number}</h2>
          <table style="width:100%;color:#ccc;font-size:14px">
            <tr><td style="color:#888;padding:6px 0">Name:</td><td><b>${full_name}</b></td></tr>
            <tr><td style="color:#888;padding:6px 0">Email:</td><td>${email}</td></tr>
            <tr><td style="color:#888;padding:6px 0">Account ID:</td><td>${account_id || "N/A"}</td></tr>
            <tr><td style="color:#888;padding:6px 0">Transaction:</td><td>${transaction_type || "N/A"}</td></tr>
            <tr><td style="color:#888;padding:6px 0">Game:</td><td>${game_played || "N/A"}</td></tr>
            <tr><td style="color:#888;padding:6px 0">Amount:</td><td>${amount ? "$" + amount : "N/A"}</td></tr>
            <tr><td style="color:#888;padding:6px 0">Priority:</td><td style="color:${priority === "urgent" ? "#ff4444" : "#f0c040"}">${(priority || "normal").toUpperCase()}</td></tr>
            <tr><td style="color:#888;padding:6px 0">Subject:</td><td><b>${subject}</b></td></tr>
          </table>
          <div style="background:#1a1a2e;border:1px solid #2a2a4a;border-radius:8px;padding:16px;margin:16px 0">
            <p style="color:#888;margin:0 0 8px">Message:</p>
            <p style="color:#fff;margin:0">${message}</p>
          </div>
          <a href="${process.env.FRONTEND_URL || "http://localhost:5174"}/admin" style="display:inline-block;background:linear-gradient(135deg,#f0c040,#c9a227);color:#000;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold">
            View in Admin Panel →
          </a>
        </div>
      `,
    });
  } catch (e) {
    console.error("Support ticket email error:", e.message);
  }

  return ticket;
};

// Get all tickets (admin)
const getAllTickets = async (status) => {
  const where = status ? `WHERE t.status = '${status}'` : "";
  const result = await pool.query(
    `SELECT t.*, u.username, u.email as user_email
     FROM support_tickets t
     JOIN users u ON t.user_id = u.id
     ${where}
     ORDER BY
       CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'normal' THEN 3 ELSE 4 END,
       t.created_at DESC`,
  );
  return result.rows;
};

// Get user's tickets
const getUserTickets = async (userId) => {
  const result = await pool.query(
    `SELECT * FROM support_tickets WHERE user_id = $1 ORDER BY created_at DESC`,
    [userId],
  );
  return result.rows;
};

// Get single ticket with replies
const getTicket = async (ticketId, userId, role) => {
  const isAdmin = ["admin", "super_admin"].includes(role);
  const where = isAdmin
    ? "WHERE t.id = $1"
    : "WHERE t.id = $1 AND t.user_id = $2";
  const params = isAdmin ? [ticketId] : [ticketId, userId];

  const ticketRes = await pool.query(
    `SELECT t.*, u.username FROM support_tickets t
     JOIN users u ON t.user_id = u.id ${where}`,
    params,
  );
  if (ticketRes.rows.length === 0) throw new Error("Ticket not found");

  const repliesRes = await pool.query(
    `SELECT r.*, u.username, u.role as user_role
     FROM support_replies r
     JOIN users u ON r.sender_id = u.id
     WHERE r.ticket_id = $1
     ORDER BY r.created_at ASC`,
    [ticketId],
  );

  return { ticket: ticketRes.rows[0], replies: repliesRes.rows };
};

// Reply to ticket
const replyToTicket = async (ticketId, senderId, senderRole, message) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const reply = await client.query(
      `INSERT INTO support_replies (ticket_id, sender_id, sender_role, message)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [ticketId, senderId, senderRole, message],
    );

    // Update ticket status
    const newStatus = ["admin", "super_admin"].includes(senderRole)
      ? "in_progress"
      : "open";
    await client.query(
      `UPDATE support_tickets SET status=$1, updated_at=NOW() WHERE id=$2`,
      [newStatus, ticketId],
    );

    await client.query("COMMIT");

    // Notify the other party via email
    const ticketRes = await pool.query(
      `SELECT t.*, u.email, u.username FROM support_tickets t
       JOIN users u ON t.user_id = u.id WHERE t.id = $1`,
      [ticketId],
    );
    const ticket = ticketRes.rows[0];

    const isAdminReply = ["admin", "super_admin"].includes(senderRole);
    const toEmail = isAdminReply ? ticket.email : process.env.ADMIN_EMAIL;
    const subject = isAdminReply
      ? `📩 Reply to your ticket ${ticket.ticket_number}`
      : `📩 User replied to ticket ${ticket.ticket_number}`;

    try {
      const nodemailer = require("nodemailer");
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: process.env.GMAIL_USER,
          pass: process.env.GMAIL_APP_PASSWORD,
        },
      });
      await transporter.sendMail({
        from: `"Nova Play Support" <${process.env.GMAIL_USER}>`,
        to: toEmail,
        subject,
        html: `
          <div style="font-family:Arial;max-width:600px;background:#0a0a1a;color:#fff;padding:40px;border-radius:12px">
            <h1 style="color:#f0c040">NOVA PLAY Support</h1>
            <p style="color:#ccc">Ticket: <b style="color:#00d4ff">${ticket.ticket_number}</b></p>
            <p style="color:#ccc">Subject: ${ticket.subject}</p>
            <div style="background:#1a1a2e;border:1px solid #2a2a4a;border-radius:8px;padding:16px;margin:16px 0">
              <p style="color:#888;margin:0 0 8px">${isAdminReply ? "Admin" : ticket.username} replied:</p>
              <p style="color:#fff;margin:0">${message}</p>
            </div>
            <a href="${process.env.FRONTEND_URL || "http://localhost:5174"}/support" style="display:inline-block;background:linear-gradient(135deg,#f0c040,#c9a227);color:#000;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold">
              View Ticket →
            </a>
          </div>
        `,
      });
    } catch (e) {
      console.error("Reply email error:", e.message);
    }

    return reply.rows[0];
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
};

// Update ticket status (admin)
const updateTicketStatus = async (ticketId, status, adminNotes) => {
  const result = await pool.query(
    `UPDATE support_tickets SET status=$1, updated_at=NOW() WHERE id=$2 RETURNING *`,
    [status, ticketId],
  );
  return result.rows[0];
};

// Submit prize delivery form
const submitPrizeDelivery = async (userId, data) => {
  const {
    bet_prize_id,
    prize_id,
    full_name,
    email,
    phone,
    address_line1,
    address_line2,
    city,
    state,
    country,
    postal_code,
    id_type,
    id_number,
    notes,
  } = data;

  const result = await pool.query(
    `INSERT INTO prize_delivery_forms
       (user_id, bet_prize_id, prize_id, full_name, email, phone,
        address_line1, address_line2, city, state, country,
        postal_code, id_type, id_number, notes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
     RETURNING *`,
    [
      userId,
      bet_prize_id || null,
      prize_id || null,
      full_name,
      email,
      phone,
      address_line1,
      address_line2 || null,
      city,
      state,
      country,
      postal_code,
      id_type,
      id_number,
      notes || null,
    ],
  );

  // Email admin
  try {
    const nodemailer = require("nodemailer");
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.GMAIL_USER,
        pass: process.env.GMAIL_APP_PASSWORD,
      },
    });
    await transporter.sendMail({
      from: `"Nova Play" <${process.env.GMAIL_USER}>`,
      to: process.env.ADMIN_EMAIL,
      subject: `🏆 Prize Delivery Request — ${full_name}`,
      html: `
        <div style="font-family:Arial;max-width:600px;background:#0a0a1a;color:#fff;padding:40px;border-radius:12px">
          <h1 style="color:#f0c040">NOVA PLAY — Prize Delivery</h1>
          <p style="color:#c084fc;font-weight:bold;font-size:1.1rem">A player has claimed their physical prize!</p>
          <table style="width:100%;color:#ccc;font-size:14px">
            <tr><td style="color:#888;padding:6px 0">Name:</td><td><b>${full_name}</b></td></tr>
            <tr><td style="color:#888;padding:6px 0">Email:</td><td>${email}</td></tr>
            <tr><td style="color:#888;padding:6px 0">Phone:</td><td>${phone}</td></tr>
            <tr><td style="color:#888;padding:6px 0">Address:</td><td>${address_line1}${address_line2 ? ", " + address_line2 : ""}</td></tr>
            <tr><td style="color:#888;padding:6px 0">City/State:</td><td>${city}, ${state}</td></tr>
            <tr><td style="color:#888;padding:6px 0">Country:</td><td>${country} ${postal_code}</td></tr>
            <tr><td style="color:#888;padding:6px 0">ID Type:</td><td>${id_type}</td></tr>
            <tr><td style="color:#888;padding:6px 0">ID Number:</td><td>${id_number}</td></tr>
            ${notes ? `<tr><td style="color:#888;padding:6px 0">Notes:</td><td>${notes}</td></tr>` : ""}
          </table>
          <a href="${process.env.FRONTEND_URL || "http://localhost:5174"}/admin" style="display:inline-block;background:linear-gradient(135deg,#c084fc,#9333ea);color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold;margin-top:16px">
            Process Delivery →
          </a>
        </div>
      `,
    });
  } catch (e) {
    console.error("Prize delivery email error:", e.message);
  }

  return result.rows[0];
};

// Get prize delivery forms (admin)
const getPrizeDeliveries = async () => {
  const result = await pool.query(
    `SELECT pdf.*, u.username, p.name as prize_name
     FROM prize_delivery_forms pdf
     JOIN users u ON pdf.user_id = u.id
     LEFT JOIN prizes p ON pdf.prize_id = p.id
     ORDER BY pdf.created_at DESC`,
  );
  return result.rows;
};

// Update delivery status (admin)
const updateDeliveryStatus = async (
  deliveryId,
  status,
  tracking_number,
  admin_notes,
) => {
  const result = await pool.query(
    `UPDATE prize_delivery_forms
     SET status=$1, tracking_number=$2, admin_notes=$3, updated_at=NOW()
     WHERE id=$4 RETURNING *`,
    [status, tracking_number || null, admin_notes || null, deliveryId],
  );
  return result.rows[0];
};

module.exports = {
  createTicket,
  getAllTickets,
  getUserTickets,
  getTicket,
  replyToTicket,
  updateTicketStatus,
  submitPrizeDelivery,
  getPrizeDeliveries,
  updateDeliveryStatus,
};
