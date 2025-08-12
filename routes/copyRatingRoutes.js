// Backend/routes/copyRatingRoutes.js
const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middlewares/auth');
const { getAllMasters, getMasterDetails } = require('../controllers/copyRatingController');

// Get all master traders
router.get('/masters', protect, authorize('client', 'admin', 'superadmin'), getAllMasters);

// Get specific master details
router.get('/master/:masterId', protect, authorize('client', 'admin', 'superadmin'), getMasterDetails);

module.exports = router;