// Backend\routes\admin\adminBotxRoutes.js
const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../../middlewares/auth');
const {
    getAllBotxRequests,
    getBotxRequest,
    approveBotxRequest,
    rejectBotxRequest,
    deactivateBotx,
    getBotxStatistics
} = require('../../controllers/admin/adminBotxController');

// Admin routes
router.get('/requests', protect, authorize('admin', 'superadmin'), getAllBotxRequests);
router.get('/requests/:id', protect, authorize('admin', 'superadmin'), getBotxRequest);
router.put('/requests/:id/approve', protect, authorize('admin', 'superadmin'), approveBotxRequest);
router.put('/requests/:id/reject', protect, authorize('admin', 'superadmin'), rejectBotxRequest);
router.put('/requests/:id/deactivate', protect, authorize('admin', 'superadmin'), deactivateBotx);
router.get('/statistics', protect, authorize('admin', 'superadmin'), getBotxStatistics);

module.exports = router;