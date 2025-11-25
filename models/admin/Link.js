// Backend\models\admin\Link.js
const mongoose = require('mongoose');

const linkSchema = new mongoose.Schema({
    playStore: {
        type: String,
        default: ''
    },
    appStore: {
        type: String,
        default: ''
    },
    desktop: {
        type: String,
        default: ''
    },
    mac: {
        type: String,
        default: ''
    },
    webPlatform: {
        type: String,
        default: ''
    },
    updatedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }
}, {
    timestamps: true
});

// Only allow one document
linkSchema.statics.getSingleton = async function () {
    let config = await this.findOne();
    if (!config) {
        config = await this.create({});
    }
    return config;
};

module.exports = mongoose.model('Link', linkSchema);