// BACKEND\models\UserSession.js
const mongoose = require('mongoose');

const UserSessionSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    sessionId: {
        type: String,
        required: true,
        unique: true
    },
    sessionToken: {
        type: String,
        required: true
    },
    role: {
        type: String,
        enum: ['client', 'admin', 'agent', 'superadmin'],
        required: true
    },
    ipAddress: String,
    userAgent: String,
    lastActivity: {
        type: Date,
        default: Date.now
    },
    expiresAt: {
        type: Date,
        required: true
    },
    isActive: {
        type: Boolean,
        default: true
    },
    isImpersonated: {
        type: Boolean,
        default: false
    },
    impersonatedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }
}, {
    timestamps: true
});

// UserSessionSchema.index({ sessionId: 1 });
UserSessionSchema.index({ userId: 1, role: 1 });
UserSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('UserSession', UserSessionSchema);