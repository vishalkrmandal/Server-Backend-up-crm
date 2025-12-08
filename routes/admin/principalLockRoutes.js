const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../../middlewares/auth');
const {
    getAllAccountsWithLockStatus,
    togglePrincipalLock,
    toggleAllPrincipalLock
} = require('../../controllers/admin/principalLockController');

router.use(protect);
router.use(authorize('admin', 'superadmin'));

router.get('/', getAllAccountsWithLockStatus);
router.put('/toggle-all', toggleAllPrincipalLock);
router.put('/:accountId', togglePrincipalLock);

module.exports = router;