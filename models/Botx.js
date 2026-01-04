// Backend\models\Botx.js
const mongoose = require('mongoose');

const botxSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    tradingAccount: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Account',
        required: true
    },
    mt5Account: {
        type: String,
        required: true
    },
    algorithmType: {
        type: String,
        enum: ['cognix', 'velnix', 'fironix'],
        required: true
    },
    algorithmName: {
        type: String,
        required: true
    },
    // Add after line 15 (after algorithmName field):
    botxMaster: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'BotxMaster',
        default: null
    },
    botxFeeDeducted: {
        type: Number,
        default: 0
    },
    botxIncentiveId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'BotxIncentive'
    },
    dailyProfit: {
        type: Number,
        default: 0
    },
    lastProfitUpdate: {
        type: Date,
        default: null
    },
    minimumDeposit: {
        type: Number,
        required: true
    },
    status: {
        type: String,
        enum: ['pending', 'approved', 'rejected'],
        default: 'pending'
    },
    rejectionReason: {
        type: String,
        default: null
    },
    approvedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    approvedAt: {
        type: Date,
        default: null
    },
    rejectedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    rejectedAt: {
        type: Date,
        default: null
    },
    isActive: {
        type: Boolean,
        default: false
    }
}, {
    timestamps: true
});

// Index for faster queries
botxSchema.index({ user: 1, status: 1 });
botxSchema.index({ tradingAccount: 1 });
botxSchema.index({ mt5Account: 1 });

module.exports = mongoose.model('Botx', botxSchema);