const supportService = require('./support.service')
const db = require('../../config/db')

const createTicket = async (req, res) => {
  try {
    const ticket = await supportService.createTicket(req.user.userId, req.body)
    const io = req.app.get('io')
    const userRes = await db.query('SELECT username FROM users WHERE id = $1', [req.user.userId])
    io.to('admins').emit('new_ticket', {
      ticket_id: ticket.id,
      username: userRes.rows[0]?.username,
      subject: ticket.subject
    })
    return res.status(201).json({ status: 'success', message: 'Ticket created successfully', data: ticket })
  } catch (err) {
    console.error('Create ticket error:', err)
    return res.status(500).json({ status: 'error', message: 'Could not create ticket' })
  }
}

const getAllTickets = async (req, res) => {
  try {
    const tickets = await supportService.getAllTickets(req.query.status)
    return res.status(200).json({ status: 'success', data: tickets })
  } catch (err) {
    return res.status(500).json({ status: 'error', message: 'Could not retrieve tickets' })
  }
}

const getUserTickets = async (req, res) => {
  try {
    const tickets = await supportService.getUserTickets(req.user.userId)
    return res.status(200).json({ status: 'success', data: tickets })
  } catch (err) {
    return res.status(500).json({ status: 'error', message: 'Could not retrieve tickets' })
  }
}

const getTicket = async (req, res) => {
  try {
    const data = await supportService.getTicket(req.params.id, req.user.userId, req.user.role)
    return res.status(200).json({ status: 'success', data })
  } catch (err) {
    if (err.message === 'Ticket not found') return res.status(404).json({ status: 'error', message: err.message })
    return res.status(500).json({ status: 'error', message: 'Could not retrieve ticket' })
  }
}

const replyToTicket = async (req, res) => {
  try {
    const { message } = req.body
    if (!message) return res.status(400).json({ status: 'error', message: 'Message is required' })

    const io = req.app.get('io')
    const reply = await supportService.replyToTicket(req.params.id, req.user.userId, req.user.role, message)

    // Get ticket owner
    const ticketRes = await db.query('SELECT user_id FROM support_tickets WHERE id = $1', [req.params.id])
    const ticketUserId = ticketRes.rows[0]?.user_id

    if (['admin', 'super_admin'].includes(req.user.role)) {
      // Admin replied — notify the ticket owner
      io.to(`user_${ticketUserId}`).emit(`ticket_reply_${ticketUserId}`, {
        reply,
        sender_role: req.user.role
      })
    } else {
      // User replied — notify admins
      io.to('admins').emit('ticket_updated', { ticket_id: req.params.id })
    }

    return res.status(201).json({ status: 'success', data: reply })
  } catch (err) {
    console.error('Reply error:', err)
    return res.status(500).json({ status: 'error', message: 'Could not send reply' })
  }
}

const updateTicketStatus = async (req, res) => {
  try {
    const ticket = await supportService.updateTicketStatus(req.params.id, req.body.status, req.body.admin_notes)
    const io = req.app.get('io')

    // Notify ticket owner
    const ticketRes = await db.query('SELECT user_id FROM support_tickets WHERE id = $1', [req.params.id])
    const ticketUserId = ticketRes.rows[0]?.user_id
    io.to(`user_${ticketUserId}`).emit(`ticket_status_${ticketUserId}`, { status: req.body.status })

    return res.status(200).json({ status: 'success', data: ticket })
  } catch (err) {
    return res.status(500).json({ status: 'error', message: 'Could not update ticket' })
  }
}

const submitPrizeDelivery = async (req, res) => {
  try {
    const form = await supportService.submitPrizeDelivery(req.user.userId, req.body)
    const io = req.app.get('io')

    // Notify all admins
    io.to('admins').emit('prize_delivery_submitted', {
      form,
      userId: req.user.userId
    })

    return res.status(201).json({ status: 'success', message: 'Delivery form submitted!', data: form })
  } catch (err) {
    console.error('Prize delivery error:', err)
    return res.status(500).json({ status: 'error', message: 'Could not submit delivery form' })
  }
}

const getPrizeDeliveries = async (req, res) => {
  try {
    const deliveries = await supportService.getPrizeDeliveries()
    return res.status(200).json({ status: 'success', data: deliveries })
  } catch (err) {
    return res.status(500).json({ status: 'error', message: 'Could not retrieve deliveries' })
  }
}

const updateDeliveryStatus = async (req, res) => {
  try {
    const { status, tracking_number, admin_notes } = req.body
    const delivery = await supportService.updateDeliveryStatus(req.params.id, status, tracking_number, admin_notes)
    return res.status(200).json({ status: 'success', data: delivery })
  } catch (err) {
    return res.status(500).json({ status: 'error', message: 'Could not update delivery' })
  }
}

module.exports = {
  createTicket,
  getAllTickets,
  getUserTickets,
  getTicket,
  replyToTicket,
  updateTicketStatus,
  submitPrizeDelivery,
  getPrizeDeliveries,
  updateDeliveryStatus
}
