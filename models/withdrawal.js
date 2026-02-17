// Backend\models\withdrawal.js

const mongoose = require('mongoose');

const WithdrawalSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    account: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Account',
        required: true
    },
    accountNumber: {
        type: String,
        required: true
    },
    accountType: {
        type: String,
        required: true
    },
    amount: {
        type: Number,
        required: true
    },
    amountToReceive: {
        type: Number,
        required: true
    },
    processingFee: {
        type: Number
    },
    paymentMethod: {
        type: String,
        required: true
    },
    bankDetails: {
        bankName: String,
        accountHolderName: String,
        accountNumber: String,
        ifscCode: String
    },
    eWalletDetails: {
        walletId: { type: String },
        type: { type: String }
    },
    status: {
        type: String,
        enum: ['Pending', 'Approved', 'Rejected'],
        default: 'Pending'
    },

    // ── OTP audit fields ───────────────────────────────────────────────
    // All three are set server-side only inside withdrawalController.
    // The client never sends these — they are set after OTP is verified.
    otpVerified: {
        type: Boolean,
        required: true,
        default: false
    },
    otpVerifiedAt: {
        // Exact timestamp when the OTP was successfully verified
        type: Date,
        default: null
    },
    otpEmailSentTo: {
        // Email address the OTP was sent to at time of withdrawal request
        // Stored for audit — useful if user changes email later
        type: String,
        default: null
    },
    // ──────────────────────────────────────────────────────────────────

    requestedDate: {
        type: Date,
        default: Date.now
    },
    approvedDate: {
        type: Date
    },
    rejectedDate: {
        type: Date
    },
    remarks: {
        type: String,
        default: ''
    },
    paymentProof: {
        utrNumber: {
            type: String
        },
        paymentDate: {
            type: Date
        },
        proofDocument: {
            filename: String,
            fileType: String,
            fileUrl: String,
            uploadedAt: Date
        }
    }
}, { timestamps: true });

module.exports = mongoose.model('Withdrawal', WithdrawalSchema);