// Backend/models/Master.js
const mongoose = require('mongoose');

const MasterSchema = new mongoose.Schema({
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
    nickname: {
        type: String,
        required: true,
        trim: true,
        maxlength: 50
    },
    commission: {
        type: Number,
        required: true,
        min: 0,
        max: 50,
        default: 0
    },
    minimumInvestment: {
        type: Number,
        required: true,
        min: 0
    },
    freeTrialEnabled: {
        type: Boolean,
        default: false
    },
    publicChatLink: {
        type: String,
        trim: true,
        default: ''
    },
    strategyDescription: {
        type: String,
        trim: true,
        maxlength: 1000,
        default: ''
    },
    copiers: [{
        copierId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Copier'
        },
        copierUserId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User'
        },
        copierAccountId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Account'
        },
        investmentAmount: {
            type: Number,
            default: 0
        },
        currentProfit: {
            type: Number,
            default: 0
        },
        totalCommissionPaid: {
            type: Number,
            default: 0
        },
        startDate: {
            type: Date,
            default: Date.now
        },
        status: {
            type: String,
            enum: ['active', 'paused', 'stopped'],
            default: 'active'
        }
    }],
    totalCopiers: {
        type: Number,
        default: 0
    },
    totalProfit: {
        type: Number,
        default: 0
    },
    totalCommissionEarned: {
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
MasterSchema.index({ user: 1 });
MasterSchema.index({ account: 1 });
MasterSchema.index({ copyId: 1 });
MasterSchema.index({ isActive: 1, createdAt: -1 });

// Virtual for populating user details
MasterSchema.virtual('userDetails', {
    ref: 'User',
    localField: 'user',
    foreignField: '_id',
    justOne: true
});

// Virtual for populating account details
MasterSchema.virtual('accountDetails', {
    ref: 'Account',
    localField: 'account',
    foreignField: '_id',
    justOne: true
});

MasterSchema.set('toJSON', { virtuals: true });
MasterSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Master', MasterSchema);