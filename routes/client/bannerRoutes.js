const express = require('express');
const router = express.Router();
const { protect } = require('../../middlewares/auth');
const bannerController = require('../../controllers/admin/bannerController');

// Client route to get active banners
router.get('/active', protect, bannerController.getActiveBanners);

module.exports = router;