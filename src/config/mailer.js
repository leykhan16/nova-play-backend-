const { Resend } = require('resend')

const resend = new Resend(process.env.RESEND_API_KEY)

const sendOTPEmail = async (email, username, otp) => {
  const { error } = await resend.emails.send({
    from: 'Nova Play <onboarding@resend.dev>',
    to: email,
    subject: 'Your Nova Play verification code',
    html: `
      <div style="font-family:Arial;max-width:500px;background:#0a0a1a;color:#fff;padding:40px;border-radius:12px;margin:0 auto">
        <h1 style="color:#f0c040;margin:0 0 20px">NOVA PLAY</h1>
        <p style="color:#ccc">Hi <b>${username}</b>,</p>
        <p style="color:#ccc">Your verification code is:</p>
        <div style="background:#1a1a2e;border:2px solid #f0c040;border-radius:10px;padding:24px;text-align:center;margin:24px 0">
          <span style="color:#f0c040;font-size:2.5rem;font-weight:900;letter-spacing:10px">${otp}</span>
        </div>
        <p style="color:#888;font-size:0.9rem">This code expires in 60 seconds. Do not share it with anyone.</p>
        <p style="color:#888;font-size:0.85rem;margin-top:20px">If you did not request this, please ignore this email.</p>
        <hr style="border:none;border-top:1px solid #2a2a4a;margin:24px 0"/>
        <p style="color:#555;font-size:0.8rem;text-align:center">Nova Play &copy; 2025 · Premium Gaming Platform</p>
      </div>
    `
  })
  if (error) throw new Error(error.message)
}

const sendSupportReplyEmail = async (toEmail, subject, message, ticketNumber) => {
  await resend.emails.send({
    from: 'Nova Play Support <onboarding@resend.dev>',
    to: toEmail,
    subject: subject,
    html: `
      <div style="font-family:Arial;max-width:500px;background:#0a0a1a;color:#fff;padding:40px;border-radius:12px">
        <h1 style="color:#f0c040">NOVA PLAY Support</h1>
        <p style="color:#ccc">Ticket: <b style="color:#00d4ff">${ticketNumber}</b></p>
        <div style="background:#1a1a2e;border:1px solid #2a2a4a;border-radius:8px;padding:16px;margin:16px 0">
          <p style="color:#fff;margin:0">${message}</p>
        </div>
        <a href="https://novaplay.vercel.app/support" style="display:inline-block;background:linear-gradient(135deg,#f0c040,#c9a227);color:#000;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold">
          View Ticket
        </a>
      </div>
    `
  }).catch(e => console.error('Support email error:', e.message))
}

const sendAdminNotificationEmail = async (subject, html) => {
  await resend.emails.send({
    from: 'Nova Play <onboarding@resend.dev>',
    to: process.env.ADMIN_EMAIL,
    subject,
    html
  }).catch(e => console.error('Admin email error:', e.message))
}

module.exports = { sendOTPEmail, sendSupportReplyEmail, sendAdminNotificationEmail }
