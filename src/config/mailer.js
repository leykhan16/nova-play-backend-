const sendOTPEmail = async (email, username, otp) => {
  try {
    const { Resend } = require('resend')
    const resend = new Resend(process.env.RESEND_API_KEY)
    await resend.emails.send({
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
          <p style="color:#888;font-size:0.9rem">This code expires in 60 seconds.</p>
        </div>
      `
    })
  } catch (err) {
    console.error('OTP email error (non-fatal):', err.message)
  }
}

const sendAdminNotificationEmail = async (subject, html) => {
  try {
    const { Resend } = require('resend')
    const resend = new Resend(process.env.RESEND_API_KEY)
    await resend.emails.send({
      from: 'Nova Play <onboarding@resend.dev>',
      to: process.env.ADMIN_EMAIL,
      subject,
      html
    })
  } catch (err) {
    console.error('Admin email error (non-fatal):', err.message)
  }
}

module.exports = { sendOTPEmail, sendAdminNotificationEmail }
