const rateLimit = require('express-rate-limit')

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  message: { status: 'error', message: 'Too many requests. Please try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
})

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { status: 'error', message: 'Too many authentication attempts. Please try again in 15 minutes.' },
  skipSuccessfulRequests: true,
})

const otpLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 3,
  message: { status: 'error', message: 'Too many OTP requests. Please wait 1 minute.' },
})

const spinLimiter = rateLimit({
  windowMs: 5 * 1000,
  max: 1,
  message: { status: 'error', message: 'Please wait before spinning again.' },
})

const paymentLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  message: { status: 'error', message: 'Too many payment requests. Please slow down.' },
})

const withdrawLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 3,
  message: { status: 'error', message: 'Maximum 3 withdrawal requests per hour.' },
})

module.exports = {
  apiLimiter,
  authLimiter,
  otpLimiter,
  spinLimiter,
  paymentLimiter,
  withdrawLimiter,
}
