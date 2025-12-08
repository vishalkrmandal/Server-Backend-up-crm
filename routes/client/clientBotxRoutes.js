const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../../middlewares/auth');
const {
    getAlgorithms,
    createBotxRequest,
    getMyBotxRequests,
    getActiveBotx,
    cancelBotxRequest,
    getBotxSummary
} = require('../../controllers/client/clientBotxController');

// Client routes
router.get('/algorithms', protect, authorize('client'), getAlgorithms);
router.post('/request', protect, authorize('client'), createBotxRequest);
router.get('/my-requests', protect, authorize('client'), getMyBotxRequests);
router.get('/active', protect, authorize('client'), getActiveBotx);
router.get('/summary', protect, authorize('client'), getBotxSummary);
router.delete('/request/:id', protect, authorize('client'), cancelBotxRequest);

module.exports = router;