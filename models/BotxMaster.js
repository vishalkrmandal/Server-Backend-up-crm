// Backend\models\BotxMaster.js

const mongoose = require('mongoose');

const botxMasterSchema = new mongoose.Schema({
    masterAccount: {
        type: String,
        required: true,
        unique: true
    },
    algorithmType: {
        type: String,
        enum: ['cognix', 'velnix', 'fironix'],
        required: true
    },
    isActive: {
        type: Boolean,
        default: true
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    }
}, {
    timestamps: true
});

module.exports = mongoose.model('BotxMaster', botxMasterSchema);