const express = require('express');
const router = express.Router();
const {
    getAllWithdrawals,
    approveWithdrawal,
    rejectWithdrawal,
    getDepositIncentives,
    approveDepositIncentive,
    rejectDepositIncentive,
    getBotxIncentives,
    approveBotxIncentive,
    rejectBotxIncentive,
    getWithdrawalDetails
} = require('../../controllers/admin/walletWithdrawalController');
const { protect, authorize } = require('../../middlewares/auth');

router.use(protect);
router.use(authorize('admin', 'superadmin'));

// Wallet withdrawals
router.get('/', getAllWithdrawals);

// Deposit incentives (STATIC ROUTES FIRST)
router.get('/deposit-incentives', getDepositIncentives);
router.put('/deposit-incentives/:id/approve', approveDepositIncentive);
router.put('/deposit-incentives/:id/reject', rejectDepositIncentive);

// BOTX incentives (ADD THESE LINES)
router.get('/botx-incentives', getBotxIncentives);
router.put('/botx-incentives/:id/approve', approveBotxIncentive);
router.put('/botx-incentives/:id/reject', rejectBotxIncentive);

// Withdrawal by ID (DYNAMIC ROUTES LAST)
router.get('/:id', getWithdrawalDetails);
router.put('/:id/approve', approveWithdrawal);
router.put('/:id/reject', rejectWithdrawal);

module.exports = router;
