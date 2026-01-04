const mongoose = require('mongoose');

const WalletWithdrawalSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    walletType: {
        type: String,
        enum: ['depositIncentive', 'tradeProfitIncentive', 'botxIncentive'],
        required: true
    },
    amount: {
        type: Number,
        required: true
    },
    withdrawalMethod: {
        type: String,
        enum: ['bank', 'wallet'],
        required: true
    },
    bankDetails: {
        bankName: String,
        accountHolderName: String,
        accountNumber: String,
        ifscSwiftCode: String
    },
    walletDetails: {
        walletType: String,
        walletAddress: String
    },
    status: {
        type: String,
        enum: ['pending', 'approved', 'rejected'],
        default: 'pending'
    },
    transactionId: String,
    adminNotes: String,
    rejectedReason: String,
    processedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    processedAt: Date
}, { timestamps: true });

module.exports = mongoose.model('WalletWithdrawal', WalletWithdrawalSchema);