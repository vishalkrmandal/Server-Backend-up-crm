const mongoose = require('mongoose');

const TempAccountSchema = new mongoose.Schema({
    originalAccountId: {
        type: mongoose.Schema.Types.ObjectId,
        required: true
    },
    originalUserId: {
        type: mongoose.Schema.Types.ObjectId,
        required: true
    },
    mt5Account: String,
    investor_pwd: String,
    master_pwd: String,
    name: String,
    leverage: String,
    accountType: String,
    groupName: String,
    platform: String,
    balance: Number,
    equity: Number,
    status: Boolean,
    managerIndex: String,
    deletedAt: {
        type: Date,
        default: Date.now
    },
    deletedReason: {
        type: String,
        default: 'Suspended user cleanup'
    }
}, { timestamps: true });

module.exports = mongoose.model('TempAccount', TempAccountSchema);