const mongoose = require('mongoose');

const DepositIncentiveSchema = new mongoose.Schema({
    depositId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Deposit',
        required: true
    },
    beneficiaryUserId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    depositorUserId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    depositAmount: {
        type: Number,
        required: true
    },
    incentiveAmount: {
        type: Number,
        required: true
    },
    incentivePercentage: {
        type: Number,
        default: 5
    },
    status: {
        type: String,
        enum: ['pending', 'approved', 'rejected'],
        default: 'pending'
    },
    processedAt: {
        type: Date
    },
    processedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }
}, { timestamps: true });

module.exports = mongoose.model('DepositIncentive', DepositIncentiveSchema);