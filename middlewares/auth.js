// Backend\middlewares\auth.js
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const config = require('../config/config');
const sessionService = require('../services/sessionService');

exports.protect = async (req, res, next) => {
    try {
        let token;
        let sessionId;
        let sessionToken;

        // Extract tokens from headers
        if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
            token = req.headers.authorization.split(' ')[1];
        }

        sessionId = req.headers['x-session-id'];
        sessionToken = req.headers['x-session-token'];

        if (!token) {
            return res.status(401).json({
                success: false,
                message: 'Not authorized, no token'
            });
        }

        if (!sessionId || !sessionToken) {
            return res.status(401).json({
                success: false,
                message: 'Session information required'
            });
        }

        // Verify JWT
        const decoded = jwt.verify(token, config.JWT_SECRET);

        // Validate session
        const sessionValidation = await sessionService.validateSession(sessionId, sessionToken, decoded.id);

        if (!sessionValidation.valid) {
            return res.status(401).json({
                success: false,
                message: sessionValidation.reason || 'Invalid session'
            });
        }

        // Get user
        const user = await User.findById(decoded.id);
        if (!user) {
            return res.status(401).json({
                success: false,
                message: 'User not found'
            });
        }

        req.user = user;
        req.session = sessionValidation.session;
        next();
    } catch (error) {
        console.error('Auth middleware error:', error);
        res.status(401).json({
            success: false,
            message: 'Not authorized'
        });
    }
};

exports.authorize = (...roles) => {
    return (req, res, next) => {
        if (!roles.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: `User role ${req.user.role} is not authorized to access this route`
            });
        }
        next();
    };
};