const express = require('express');
const router = express.Router();
const {
    searchUsersByEmail,
    adminCreateIBConfiguration
} = require('../../controllers/admin/ibClientAdminConfigurationController');
const { protect, authorize } = require('../../middlewares/auth');

router.use(protect);

// Admin IB Form - Search users
router.get(
    '/search-users',
    authorize('admin', 'superadmin'),
    searchUsersByEmail
);

// Admin IB Form - Create IB with parent
router.post(
    '/create-with-parent',
    authorize('admin', 'superadmin'),
    adminCreateIBConfiguration
);

// ADD THIS LINE - This was missing!
module.exports = router;