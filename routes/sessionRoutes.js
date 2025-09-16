// BACKEND\routes\sessionRoutes.js

const express = require('express');
const router = express.Router();
const { protect } = require('../middlewares/auth');
const sessionService = require('../services/sessionService');

// Extend current session
router.post('/extend', protect, async (req, res) => {
    try {
        const success = await sessionService.extendSession(req.session.sessionId);

        res.json({
            success,
            message: success ? 'Session extended' : 'Failed to extend session'
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Session extension failed'
        });
    }
});

// Get user's active sessions
router.get('/active', protect, async (req, res) => {
    try {
        const sessions = await sessionService.getUserActiveSessions(req.user._id);

        res.json({
            success: true,
            sessions
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Failed to retrieve sessions'
        });
    }
});

// Logout from specific session
router.delete('/:sessionId', protect, async (req, res) => {
    try {
        const success = await sessionService.invalidateSession(req.params.sessionId);

        res.json({
            success,
            message: success ? 'Session terminated' : 'Failed to terminate session'
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Session termination failed'
        });
    }
});

// Logout from all sessions
router.delete('/all/logout', protect, async (req, res) => {
    try {
        const success = await sessionService.invalidateAllUserSessions(req.user._id);

        res.json({
            success,
            message: success ? 'All sessions terminated' : 'Failed to terminate sessions'
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Bulk session termination failed'
        });
    }
});

module.exports = router;