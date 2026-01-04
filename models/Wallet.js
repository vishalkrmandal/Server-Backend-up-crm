const mongoose = require('mongoose');

const WalletSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        unique: true
    },
    depositIncentiveBalance: {
        type: Number,
        default: 0
    },
    tradeProfitIncentiveBalance: {
        type: Number,
        default: 0
    },
    botxIncentiveBalance: {
        type: Number,
        default: 0
    },
    totalBalance: {
        type: Number,
        default: 0
    }
}, { timestamps: true });

// Update total balance before saving
WalletSchema.pre('save', function (next) {
    this.totalBalance = this.depositIncentiveBalance +
        this.tradeProfitIncentiveBalance +
        this.botxIncentiveBalance;
    next();
});

module.exports = mongoose.model('Wallet', WalletSchema);