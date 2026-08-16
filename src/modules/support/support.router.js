const express = require('express')
const router  = express.Router()
const ctrl    = require('./support.controller')
const { authenticate, authorizeAdmin } = require('../../middleware/auth')

// ── Specific routes FIRST (before /:id) ──────────────────────────────────────

// Admin routes
router.get('/all',                    authenticate, authorizeAdmin, ctrl.getAllTickets)
router.get('/prize-deliveries',       authenticate, authorizeAdmin, ctrl.getPrizeDeliveries)
router.put('/prize-deliveries/:id',   authenticate, authorizeAdmin, ctrl.updateDeliveryStatus)

// Prize delivery (user)
router.post('/prize-delivery',        authenticate, ctrl.submitPrizeDelivery)

// User routes
router.post('/',                      authenticate, ctrl.createTicket)
router.get('/my-tickets',             authenticate, ctrl.getUserTickets)

// ── Dynamic routes LAST ───────────────────────────────────────────────────────
router.get('/:id',                    authenticate, ctrl.getTicket)
router.post('/:id/reply',             authenticate, ctrl.replyToTicket)
router.put('/:id/status',             authenticate, authorizeAdmin, ctrl.updateTicketStatus)

module.exports = router
