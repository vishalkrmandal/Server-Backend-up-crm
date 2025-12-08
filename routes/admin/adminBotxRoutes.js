const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../../middlewares/auth');
const {
    getAllBotxRequests,
    getBotxRequest,
    approveBotxRequest,
    rejectBotxRequest,
    deactivateBotx,
    getBotxStatistics,
    createBotxMaster,
    getAllBotxMasters,
    deleteBotxMaster,
    getBotxAccountsSummary
} = require('../../controllers/admin/adminBotxController');

// Admin routes
router.get('/requests', protect, authorize('admin', 'superadmin'), getAllBotxRequests);
router.get('/requests/:id', protect, authorize('admin', 'superadmin'), getBotxRequest);
router.put('/requests/:id/approve', protect, authorize('admin', 'superadmin'), approveBotxRequest);
router.put('/requests/:id/reject', protect, authorize('admin', 'superadmin'), rejectBotxRequest);
router.put('/requests/:id/deactivate', protect, authorize('admin', 'superadmin'), deactivateBotx);
router.get('/statistics', protect, authorize('admin', 'superadmin'), getBotxStatistics);

// BOTX Master routes
router.post('/masters', protect, authorize('admin', 'superadmin'), createBotxMaster);
router.get('/masters', protect, authorize('admin', 'superadmin'), getAllBotxMasters);
router.delete('/masters/:id', protect, authorize('admin', 'superadmin'), deleteBotxMaster);

// Summary route
router.get('/accounts-summary', protect, authorize('admin', 'superadmin'), getBotxAccountsSummary);

module.exports = router;