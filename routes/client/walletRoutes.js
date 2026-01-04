const express = require('express');
const router = express.Router();
const {
    getWalletBalance,
    requestWithdrawal,
    getWithdrawalHistory,
    getDepositIncentives,
    getProfileDetails,
    getTradeProfitIncentives,
    getBotxIncentives
} = require('../../controllers/client/walletController');
const { protect } = require('../../middlewares/auth');

router.use(protect);

router.get('/balance', getWalletBalance);
router.post('/withdraw', requestWithdrawal);
router.get('/withdrawals', getWithdrawalHistory);
router.get('/deposit-incentives', getDepositIncentives);

router.get('/botx-incentives', getBotxIncentives);
router.get('/trade-profit-incentives', getTradeProfitIncentives);

router.get('/profile-details', getProfileDetails);

module.exports = router;