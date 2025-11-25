const express = require('express');
const router = express.Router();
const Link = require('../../models/admin/Link');
const { protect } = require('../../middlewares/auth');

// Get platform links (public or protected based on your needs)
router.get('/links', protect, async (req, res) => {
    try {
        const links = await Link.getSingleton();
        res.status(200).json({
            success: true,
            data: links
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Failed to fetch platform links'
        });
    }
});

module.exports = router;