// Backend/models/Copier.js
const mongoose = require('mongoose');

const CopierSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    copyId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Copy',
        required: true
    },
    account: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Account',
        required: true
    },
    masters: [{
        masterId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Master',
            required: true
        },
        masterUserId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true
        },
        masterAccountId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Account',
            required: true
        },
        investmentAmount: {
            type: Number,
            required: true,
            min: 0
        },
        copyRatio: {
            type: Number,
            default: 1, // 1x, 2x, 3x etc.
            min: 0.1,
            max: 10
        },
        currentProfit: {
            type: Number,
            default: 0
        },
        totalCommissionPaid: {
            type: Number,
            default: 0
        },
        totalEarned: {
            type: Number,
            default: 0
        },
        startDate: {
            type: Date,
            default: Date.now
        },
        endDate: {
            type: Date,
            default: null
        },
        status: {
            type: String,
            enum: ['active', 'paused', 'stopped'],
            default: 'active'
        },
        freeTrialUsed: {
            type: Boolean,
            default: false
        },
        freeTrialEndDate: {
            type: Date,
            default: null
        }
    }],
    totalInvestment: {
        type: Number,
        default: 0
    },
    totalProfit: {
        type: Number,
        default: 0
    },
    totalCommissionPaid: {
        type: Number,
        default: 0
    },
    isActive: {
        type: Boolean,
        default: true
    }
}, {
    timestamps: true
});

// Indexes for better performance
CopierSchema.index({ user: 1 });
CopierSchema.index({ account: 1 });
CopierSchema.index({ copyId: 1 });
CopierSchema.index({ 'masters.masterId': 1 });
CopierSchema.index({ isActive: 1, createdAt: -1 });

// Virtual for populating user details
CopierSchema.virtual('userDetails', {
    ref: 'User',
    localField: 'user',
    foreignField: '_id',
    justOne: true
});

// Virtual for populating account details
CopierSchema.virtual('accountDetails', {
    ref: 'Account',
    localField: 'account',
    foreignField: '_id',
    justOne: true
});

CopierSchema.set('toJSON', { virtuals: true });
CopierSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Copier', CopierSchema);