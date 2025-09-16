// Backend/routes/admin/adminTransactionRoutes.js
const express = require('express');
const { getAllTransactions } = require('../../controllers/admin/adminTransactionController');
const router = express.Router();
const { protect } = require('../../middlewares/auth');

// Apply authentication middleware to all routes
router.use(protect);

console.log('Admin Transaction Routes Loaded');

// Get all transactions
router.get('/', getAllTransactions);

module.exports = router;