const mongoose = require('mongoose');

const TradeProfitIncentiveSchema = new mongoose.Schema({
    tradeId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'IBClosedTrades',
        required: true
    },
    beneficiaryUserId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    beneficiaryIBConfigId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'IBClientConfiguration',
        required: true
    },
    traderUserId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    traderMT5Account: {
        type: String,
        required: true
    },
    level: {
        type: Number,
        required: true,
        min: 1,
        max: 15
    },
    profitAmount: {
        type: Number,
        required: true
    },
    incentivePercentage: {
        type: Number,
        required: true
    },
    incentiveAmount: {
        type: Number,
        required: true
    },
    symbol: {
        type: String,
        required: true
    },
    openTime: {
        type: Date,
        required: true
    },
    closeTime: {
        type: Date,
        required: true
    },
    status: {
        type: String,
        enum: ['confirmed'],
        default: 'confirmed'
    }
}, { timestamps: true });

// Indexes
TradeProfitIncentiveSchema.index({ beneficiaryUserId: 1, createdAt: -1 });
TradeProfitIncentiveSchema.index({ traderUserId: 1 });
TradeProfitIncentiveSchema.index({ tradeId: 1 });

// Unique index to prevent duplicates
TradeProfitIncentiveSchema.index({
    tradeId: 1,
    beneficiaryUserId: 1,
    level: 1
}, { unique: true });

module.exports = mongoose.model('TradeProfitIncentive', TradeProfitIncentiveSchema);