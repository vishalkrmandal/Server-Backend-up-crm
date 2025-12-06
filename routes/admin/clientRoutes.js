// Backend\routes\admin\clientRoutes.js
const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../../middlewares/auth');
const {
    getAllClients,
    getClientDetails,
    updateClient,
    updateClientPassword,
    getClientPassword,
    suspendClient,
    activateClient,
    exportToExcel,
    exportToPdf,
    getUserAccounts,
    toggleWithdrawal,
    toggleWithdrawalForAll
} = require('../../controllers/admin/clientController');

// Protected routes
router.use(protect);
console.log('Client Routes Loaded');

// Admin/Superadmin only routes
router.use(authorize('client', 'admin', 'superadmin'));
console.log('Authorized Roles: client, admin, superadmin');

// ==========================================
// SPECIFIC LITERAL ROUTES (NO PARAMETERS) - MUST BE FIRST
// ==========================================

// Get all clients (root route)
router.get('/', getAllClients);

// Toggle withdrawal for all users
router.put('/toggle-withdrawal-all', toggleWithdrawalForAll);

// Export data
router.get('/export/excel', exportToExcel);
router.get('/export/pdf', exportToPdf);

// ==========================================
// LITERAL PATHS WITH PARAMETERS
// ==========================================

// Get accounts for a specific user
router.get('/users/:userId/accounts', getUserAccounts);

// ==========================================
// PARAMETERIZED ROUTES WITH ADDITIONAL SEGMENTS
// ==========================================

// Password management
router.put('/:id/update-password', updateClientPassword);
router.get('/:id/password', getClientPassword);

// Status management
router.put('/:id/suspend', suspendClient);
router.put('/:id/activate', activateClient);

// Toggle withdrawal ability for single user
router.put('/:id/toggle-withdrawal', toggleWithdrawal);

// ==========================================
// GENERIC PARAMETERIZED ROUTES - MUST BE LAST
// ==========================================

// Get single client
router.get('/:id', getClientDetails);

// Update client
router.put('/:id', updateClient);

module.exports = router;