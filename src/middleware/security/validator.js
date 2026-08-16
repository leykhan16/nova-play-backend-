const { body, param, query, validationResult } = require('express-validator')

// Return validation errors as response
const validate = (req, res, next) => {
  const errors = validationResult(req)
  if (!errors.isEmpty()) {
    return res.status(400).json({
      status: 'error',
      message: errors.array()[0].msg,
      errors: errors.array()
    })
  }
  next()
}

// Auth validators
const registerRules = [
  body('email')
    .isEmail().withMessage('Valid email is required')
    .normalizeEmail()
    .isLength({ max: 255 }).withMessage('Email too long'),
  body('username')
    .trim()
    .isLength({ min: 3, max: 30 }).withMessage('Username must be 3-30 characters')
    .matches(/^[a-zA-Z0-9_]+$/).withMessage('Username can only contain letters, numbers and underscores'),
  body('password')
    .isLength({ min: 8, max: 128 }).withMessage('Password must be 8-128 characters')
    .matches(/[A-Z]/).withMessage('Password must contain at least one uppercase letter')
    .matches(/[0-9]/).withMessage('Password must contain at least one number'),
]

const loginRules = [
  body('email').isEmail().withMessage('Valid email is required').normalizeEmail(),
  body('password').notEmpty().withMessage('Password is required').isLength({ max: 128 }),
]

const otpRules = [
  body('email').isEmail().withMessage('Valid email is required').normalizeEmail(),
  body('otp').isLength({ min: 6, max: 6 }).withMessage('OTP must be 6 digits').isNumeric().withMessage('OTP must be numeric'),
]

// Game validators
const spinRules = [
  body('betAmount')
    .isFloat({ min: 100, max: 1000000 }).withMessage('Bet must be between $100 and $1,000,000'),
  body('currency')
    .optional()
    .isIn(['USD', 'EUR', 'GBP']).withMessage('Invalid currency'),
]

const betRules = [
  body('amount')
    .isFloat({ min: 1, max: 1000000 }).withMessage('Bet must be between $1 and $1,000,000'),
  body('currency')
    .optional()
    .isIn(['USD', 'EUR', 'GBP']).withMessage('Invalid currency'),
]

const cashoutRules = [
  body('currentMultiplier')
    .isFloat({ min: 1.0, max: 1000000 }).withMessage('Invalid multiplier'),
]

// Payment validators
const paymentRules = [
  body('amount')
    .isFloat({ min: 100, max: 1000000 }).withMessage('Amount must be between $100 and $1,000,000'),
  body('payment_method')
    .isIn(['card', 'bank_transfer', 'crypto', 'zelle', 'apple_pay', 'gift_card'])
    .withMessage('Invalid payment method'),
  body('currency')
    .optional()
    .isIn(['USD', 'EUR', 'GBP']).withMessage('Invalid currency'),
]

const withdrawRules = [
  body('amount')
    .isFloat({ min: 5000, max: 10000000 }).withMessage('Minimum withdrawal is $5,000'),
  body('currency')
    .optional()
    .isIn(['USD', 'EUR', 'GBP']).withMessage('Invalid currency'),
]

// Support validators
const ticketRules = [
  body('full_name').trim().isLength({ min: 2, max: 100 }).withMessage('Full name is required'),
  body('email').isEmail().withMessage('Valid email is required').normalizeEmail(),
  body('subject').trim().isLength({ min: 3, max: 255 }).withMessage('Subject must be 3-255 characters'),
  body('message').trim().isLength({ min: 10, max: 5000 }).withMessage('Message must be 10-5000 characters'),
  body('priority').optional().isIn(['low', 'normal', 'high', 'urgent']).withMessage('Invalid priority'),
]

const replyRules = [
  body('message').trim().isLength({ min: 1, max: 5000 }).withMessage('Reply cannot be empty'),
]

// UUID param validator
const uuidRules = [
  param('id').isUUID().withMessage('Invalid ID format'),
]

module.exports = {
  validate,
  registerRules,
  loginRules,
  otpRules,
  spinRules,
  betRules,
  cashoutRules,
  paymentRules,
  withdrawRules,
  ticketRules,
  replyRules,
  uuidRules,
}