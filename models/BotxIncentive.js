const mongoose = require('mongoose');

const BotxIncentiveSchema = new mongoose.Schema({
    beneficiaryUserId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    copierUserId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    botxRequestId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Botx',
        required: true
    },
    copierAccountId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Account',
        required: true
    },
    incentiveAmount: {
        type: Number,
        required: true,
        default: 30
    },
    status: {
        type: String,
        enum: ['pending', 'approved', 'rejected'],
        default: 'pending'
    },
    processedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    processedAt: {
        type: Date
    }
}, { timestamps: true });

module.exports = mongoose.model('BotxIncentive', BotxIncentiveSchema);