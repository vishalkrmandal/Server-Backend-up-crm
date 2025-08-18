// Backend/routes/copyTradingRoutes.js
const express = require('express');
const router = express.Router();
const { protect } = require('../middlewares/auth');
const masterController = require('../controllers/copyMasterController');
const copierController = require('../controllers/copierController');

// Master Routes
router.get('/masters', protect, masterController.getMasters);
router.get('/masters/public', protect, masterController.getPublicMasters);
router.get('/masters/:id', protect, masterController.getMaster);
router.post('/masters', protect, masterController.createMaster);
router.put('/masters/:id', protect, masterController.updateMaster);
router.get('/masters/:id/copiers', protect, masterController.getMasterCopiers);
router.delete('/masters/:id', protect, masterController.deleteMaster);
router.get('/masters-accounts', protect, masterController.getMasterAccounts);

// Copier Routes
router.get('/copiers', protect, copierController.getCopiers);
router.get('/copiers/:id', protect, copierController.getCopier);
router.post('/copiers/start-copying', protect, copierController.startCopying);
router.post('/copiers/stop-copying', protect, copierController.stopCopying);
router.get('/copiers/:copierId/masters/:masterId/trades', protect, copierController.getCopierTrades);
router.get('/copiers/:id/stats', protect, copierController.getCopierStats);

module.exports = router;