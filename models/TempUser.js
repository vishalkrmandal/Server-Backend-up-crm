const mongoose = require('mongoose');

const TempUserSchema = new mongoose.Schema({
    originalUserId: {
        type: mongoose.Schema.Types.ObjectId,
        required: true
    },
    firstname: String,
    lastname: String,
    email: String,
    role: String,
    country: {
        name: String,
        state: String
    },
    phone: String,
    dateofbirth: Date,
    status: String,
    referredBy: String,
    deletedAt: {
        type: Date,
        default: Date.now
    },
    deletedReason: {
        type: String,
        default: 'Suspended user cleanup'
    }
}, { timestamps: true });

module.exports = mongoose.model('TempUser', TempUserSchema);