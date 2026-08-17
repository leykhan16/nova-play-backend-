const express    = require('express')
const cors       = require('cors')
const helmet     = require('helmet')
const http       = require('http')
const { Server } = require('socket.io')
require('dotenv').config()

const pool          = require('./config/db')
const authRouter    = require('./modules/auth/auth.router')
const gamesRouter   = require('./modules/games/games.router')
const walletRouter  = require('./modules/wallet/wallet.router')
const paymentsRouter= require('./modules/payments/payments.router')
const supportRouter = require('./modules/support/support.router')

const {
  apiLimiter, authLimiter, otpLimiter
} = require('./middleware/security/rateLimiter')
const { sanitizeBody } = require('./middleware/security/activityMonitor')
const { authenticate } = require('./middleware/auth')

const app    = express()
app.set("trust proxy", 1)
const server = http.createServer(app)

// ── Socket.io ────────────────────────────────────────────────────────────────
const io = new Server(server, {
  cors: {
    origin: ['https://novaplay.vercel.app', 'http://localhost:5173', 'http://localhost:5174'],
    methods: ['GET','POST'],
    credentials: true
  }
})
app.set('io', io)
global._io = io

// ── Security middleware ───────────────────────────────────────────────────────
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc:  ["'self'", "'unsafe-inline'", 'https://js.stripe.com'],
      styleSrc:   ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      imgSrc:     ["'self'", 'data:', 'https://images.unsplash.com', 'https://res.cloudinary.com'],
      connectSrc: ["'self'", 'https://api.stripe.com'],
      fontSrc:    ["'self'", 'https://fonts.gstatic.com'],
      frameSrc:   ["'self'", 'https://js.stripe.com'],
      objectSrc:  ["'none'"],
    },
  },
  crossOriginEmbedderPolicy: false,
}))

app.use(apiLimiter)
app.use(sanitizeBody)
app.use(cors({
  origin: [
    'https://novaplay.vercel.app',
    'http://localhost:5173',
    'http://localhost:5174'
  ],
  credentials: true,
  methods: ['GET','POST','PUT','DELETE','OPTIONS'],
  allowedHeaders: ['Content-Type','Authorization']
}))

// ── Body parser MUST come before routes ──────────────────────────────────────
app.use(express.json())
app.use(express.urlencoded({ extended: true }))

// ── Auth rate limiting ────────────────────────────────────────────────────────
app.use('/api/auth/login',      authLimiter)
app.use('/api/auth/register',   authLimiter)
app.use('/api/auth/verify-otp', otpLimiter)
app.use('/api/auth/resend-otp', otpLimiter)

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT NOW()')
    res.json({ status: 'ok', message: 'Nova Play API is running', timestamp: new Date().toISOString() })
  } catch (err) {
    res.status(500).json({ status: 'error', message: 'Database connection failed' })
  }
})

// ── Protected test route ──────────────────────────────────────────────────────
app.get('/api/protected', authenticate, (req, res) => {
  res.json({ status: 'success', message: `Welcome ${req.user.userId}, role: ${req.user.role}` })
})

// ── API Routes ────────────────────────────────────────────────────────────────
app.use('/api/auth',     authRouter)
app.use('/api/wallet',   walletRouter)
app.use('/api/payments', paymentsRouter)
app.use('/api/games',    gamesRouter)
app.use('/api/support',  supportRouter)

// ── Socket.io handlers ────────────────────────────────────────────────────────
io.on('connection', (socket) => {
  console.log(`🔌 Client connected: ${socket.id}`)

  // User joins their personal room for targeted notifications
  socket.on('join_user_room', (data) => {
    if (data.userId) {
      socket.join(`user_${data.userId}`)
      console.log(`👤 User ${data.userId} joined personal room`)
    }
  })

  // Admins join admin room
  socket.on('join_admin_room', (data) => {
    if (['admin','super_admin'].includes(data.role)) {
      socket.join('admins')
      console.log(`👮 Admin joined notification room: ${socket.id}`)
    }
  })

  socket.on('disconnect', () => {
    console.log(`🔌 Client disconnected: ${socket.id}`)
  })
})

// ── Start server ──────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000
server.listen(PORT, () => {
  console.log(`🎰 Nova Play server running on port ${PORT}`)
})
