// Backend/models/CopyTrade.js
const mongoose = require('mongoose');

const CopyTradeSchema = new mongoose.Schema({
    masterId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Master',
        required: true
    },
    copierId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Copier',
        required: true
    },
    masterTradeId: {
        type: String,
        required: true
    },
    copierTradeId: {
        type: String,
        required: true
    },
    symbol: {
        type: String,
        required: true
    },
    volume: {
        type: Number,
        required: true
    },
    openPrice: {
        type: Number,
        required: true
    },
    closePrice: {
        type: Number,
        default: null
    },
    profit: {
        type: Number,
        default: 0
    },
    commission: {
        type: Number,
        default: 0
    },
    commissionRate: {
        type: Number,
        required: true
    },
    copyRatio: {
        type: Number,
        required: true
    },
    status: {
        type: String,
        enum: ['open', 'closed', 'cancelled'],
        default: 'open'
    },
    openTime: {
        type: Date,
        default: Date.now
    },
    closeTime: {
        type: Date,
        default: null
    }
}, {
    timestamps: true
});

// Indexes for better performance
CopyTradeSchema.index({ masterId: 1, copierId: 1 });
CopyTradeSchema.index({ masterTradeId: 1 });
CopyTradeSchema.index({ copierTradeId: 1 });
CopyTradeSchema.index({ status: 1, openTime: -1 });

module.exports = mongoose.model('CopyTrade', CopyTradeSchema);