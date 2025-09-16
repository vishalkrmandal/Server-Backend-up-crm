const UserSession = require('../models/UserSession');
const crypto = require('crypto');

class SessionService {
    async validateSession(sessionId, sessionToken, userId) {
        try {
            const hashedToken = crypto.createHash('sha256').update(sessionToken).digest('hex');

            const session = await UserSession.findOne({
                sessionId,
                sessionToken: hashedToken,
                userId,
                isActive: true,
                expiresAt: { $gt: new Date() }
            });

            if (!session) {
                return { valid: false, reason: 'Invalid or expired session' };
            }

            // Update last activity
            session.lastActivity = new Date();
            await session.save();

            return { valid: true, session };
        } catch (error) {
            console.error('Session validation error:', error);
            return { valid: false, reason: 'Session validation failed' };
        }
    }

    async extendSession(sessionId, minutes = 30) {
        try {
            await UserSession.findOneAndUpdate(
                { sessionId, isActive: true },
                {
                    expiresAt: new Date(Date.now() + minutes * 60 * 1000),
                    lastActivity: new Date()
                }
            );
            return true;
        } catch (error) {
            console.error('Session extension error:', error);
            return false;
        }
    }

    async invalidateSession(sessionId) {
        try {
            await UserSession.findOneAndUpdate(
                { sessionId },
                { isActive: false }
            );
            return true;
        } catch (error) {
            console.error('Session invalidation error:', error);
            return false;
        }
    }

    async invalidateAllUserSessions(userId, exceptSessionId = null) {
        try {
            const query = { userId, isActive: true };
            if (exceptSessionId) {
                query.sessionId = { $ne: exceptSessionId };
            }

            await UserSession.updateMany(query, { isActive: false });
            return true;
        } catch (error) {
            console.error('Bulk session invalidation error:', error);
            return false;
        }
    }

    async getUserActiveSessions(userId) {
        try {
            return await UserSession.find({
                userId,
                isActive: true,
                expiresAt: { $gt: new Date() }
            }).select('sessionId role lastActivity ipAddress isImpersonated');
        } catch (error) {
            console.error('Get user sessions error:', error);
            return [];
        }
    }

    async cleanupExpiredSessions() {
        try {
            const result = await UserSession.deleteMany({
                expiresAt: { $lt: new Date() }
            });
            return result.deletedCount;
        } catch (error) {
            console.error('Session cleanup error:', error);
            return 0;
        }
    }
}

module.exports = new SessionService();