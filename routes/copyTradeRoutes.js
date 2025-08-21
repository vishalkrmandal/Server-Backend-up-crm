// Backend/routes/copyTradingRoutes.js
const express = require('express');
const router = express.Router();
const { protect } = require('../middlewares/auth');
const masterController = require('../controllers/copyMasterController');

// Master Routes
router.get('/masters', protect, masterController.getMasters);
router.get('/masters/public', protect, masterController.getPublicMasters);
router.get('/masters/:id', protect, masterController.getMaster);
router.post('/masters', protect, masterController.createMaster);
router.put('/masters/:id', protect, masterController.updateMaster);
router.get('/masters/:id/copiers', protect, masterController.getMasterCopiers);
router.delete('/masters/:id', protect, masterController.deleteMaster);
router.get('/masters-accounts', protect, masterController.getMasterAccounts);

module.exports = router;