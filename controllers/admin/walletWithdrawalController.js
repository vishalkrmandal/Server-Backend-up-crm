// Backend\controllers\admin\walletWithdrawalController.js

const WalletWithdrawal = require('../../models/WalletWithdrawal');
const Wallet = require('../../models/Wallet');
const User = require('../../models/User');
const DepositIncentive = require('../../models/DepositIncentive');
const Account = require('../../models/client/Account');
const BotxIncentive = require('../../models/BotxIncentive');


// @desc    Get all wallet withdrawal requests
// @route   GET /api/admin/wallet-withdrawals
// @access  Private (Admin)
exports.getAllWithdrawals = async (req, res) => {
    try {
        const { status, walletType } = req.query;

        const query = {};
        if (status && status !== 'all') query.status = status;
        if (walletType) query.walletType = walletType;

        const withdrawals = await WalletWithdrawal.find(query)
            .populate('userId', 'firstname lastname email')
            .sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            withdrawals
        });
    } catch (error) {
        console.error('Get All Wallet Withdrawals error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while fetching withdrawals.'
        });
    }
};

// @desc    Get wallet withdrawal details by ID
// @route   GET /api/admin/wallet-withdrawals/:id
// @access  Private (Admin)
exports.getWithdrawalDetails = async (req, res) => {
    try {
        const { id } = req.params;

        const withdrawal = await WalletWithdrawal.findById(id)
            .populate('userId', 'firstname lastname email country phone')
            .lean();

        if (!withdrawal) {
            return res.status(404).json({
                success: false,
                message: 'Withdrawal request not found.'
            });
        }

        res.status(200).json({
            success: true,
            withdrawal
        });

    } catch (error) {
        console.error('Get Wallet Withdrawal Details error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while fetching withdrawal details.'
        });
    }
};

// @desc    Approve wallet withdrawal
// @route   PUT /api/admin/wallet-withdrawals/:id/approve
// @access  Private (Admin)
exports.approveWithdrawal = async (req, res) => {
    try {
        const { id } = req.params;
        const { transactionId, adminNotes } = req.body;

        const withdrawal = await WalletWithdrawal.findById(id);
        if (!withdrawal) {
            return res.status(404).json({
                success: false,
                message: 'Withdrawal request not found'
            });
        }

        if (withdrawal.status !== 'pending') {
            return res.status(400).json({
                success: false,
                message: 'Only pending withdrawals can be approved'
            });
        }

        // Get user's wallet
        const wallet = await Wallet.findOne({ userId: withdrawal.userId });
        if (!wallet) {
            return res.status(404).json({
                success: false,
                message: 'Wallet not found'
            });
        }

        // Check balance
        let balanceField;
        switch (withdrawal.walletType) {
            case 'depositIncentive':
                balanceField = 'depositIncentiveBalance';
                break;
            case 'tradeProfitIncentive':
                balanceField = 'tradeProfitIncentiveBalance';
                break;
            case 'botxIncentive':
                balanceField = 'botxIncentiveBalance';
                break;
        }

        if (wallet[balanceField] < withdrawal.amount) {
            return res.status(400).json({
                success: false,
                message: 'Insufficient balance'
            });
        }

        // Deduct from wallet
        wallet[balanceField] -= withdrawal.amount;
        await wallet.save();

        // Update withdrawal
        withdrawal.status = 'approved';
        withdrawal.transactionId = transactionId;
        withdrawal.adminNotes = adminNotes;
        withdrawal.processedBy = req.user.id;
        withdrawal.processedAt = new Date();
        await withdrawal.save();

        res.status(200).json({
            success: true,
            message: 'Withdrawal approved successfully',
            withdrawal
        });

    } catch (error) {
        console.error('Approve Wallet Withdrawal error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while approving withdrawal.'
        });
    }
};

// @desc    Reject wallet withdrawal
// @route   PUT /api/admin/wallet-withdrawals/:id/reject
// @access  Private (Admin)
exports.rejectWithdrawal = async (req, res) => {
    try {
        const { id } = req.params;
        const { rejectedReason, adminNotes } = req.body;

        if (!rejectedReason) {
            return res.status(400).json({
                success: false,
                message: 'Rejection reason is required'
            });
        }

        const withdrawal = await WalletWithdrawal.findById(id);
        if (!withdrawal) {
            return res.status(404).json({
                success: false,
                message: 'Withdrawal request not found'
            });
        }

        if (withdrawal.status !== 'pending') {
            return res.status(400).json({
                success: false,
                message: 'Only pending withdrawals can be rejected'
            });
        }

        withdrawal.status = 'rejected';
        withdrawal.rejectedReason = rejectedReason;
        withdrawal.adminNotes = adminNotes;
        withdrawal.processedBy = req.user.id;
        withdrawal.processedAt = new Date();
        await withdrawal.save();

        res.status(200).json({
            success: true,
            message: 'Withdrawal rejected successfully',
            withdrawal
        });

    } catch (error) {
        console.error('Reject Wallet Withdrawal error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while rejecting withdrawal.'
        });
    }
};

// @desc    Get deposit incentive requests
// @route   GET /api/admin/deposit-incentives
// @access  Private (Admin)
exports.getDepositIncentives = async (req, res) => {
    try {
        const { status } = req.query;

        const query = {};
        if (status && status !== 'all') query.status = status;

        const incentives = await DepositIncentive.find(query)
            .populate('beneficiaryUserId', 'firstname lastname email')
            .populate('depositorUserId', 'firstname lastname email')
            .populate('depositId', 'amount')
            .sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            incentives
        });
    } catch (error) {
        console.error('Get Deposit Incentives error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while fetching deposit incentives.'
        });
    }
};

// @desc    Approve deposit incentive
// @route   PUT /api/admin/deposit-incentives/:id/approve
// @access  Private (Admin)
exports.approveDepositIncentive = async (req, res) => {
    try {
        const { id } = req.params;

        const incentive = await DepositIncentive.findById(id);
        if (!incentive) {
            return res.status(404).json({
                success: false,
                message: 'Deposit incentive not found'
            });
        }

        if (incentive.status !== 'pending') {
            return res.status(400).json({
                success: false,
                message: 'Only pending incentives can be approved'
            });
        }

        // Get or create wallet for beneficiary
        let wallet = await Wallet.findOne({ userId: incentive.beneficiaryUserId });
        if (!wallet) {
            wallet = await Wallet.create({
                userId: incentive.beneficiaryUserId,
                depositIncentiveBalance: 0,
                tradeProfitIncentiveBalance: 0,
                botxIncentiveBalance: 0
            });
        }

        // Add incentive to wallet
        wallet.depositIncentiveBalance += incentive.incentiveAmount;
        await wallet.save();

        // Update incentive status
        incentive.status = 'approved';
        incentive.processedBy = req.user.id;
        incentive.processedAt = new Date();
        await incentive.save();

        res.status(200).json({
            success: true,
            message: 'Deposit incentive approved successfully',
            incentive
        });

    } catch (error) {
        console.error('Approve Deposit Incentive error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while approving deposit incentive.'
        });
    }
};

// @desc    Reject deposit incentive
// @route   PUT /api/admin/deposit-incentives/:id/reject
// @access  Private (Admin)
exports.rejectDepositIncentive = async (req, res) => {
    try {
        const { id } = req.params;

        const incentive = await DepositIncentive.findById(id);
        if (!incentive) {
            return res.status(404).json({
                success: false,
                message: 'Deposit incentive not found'
            });
        }

        if (incentive.status !== 'pending') {
            return res.status(400).json({
                success: false,
                message: 'Only pending incentives can be rejected'
            });
        }

        incentive.status = 'rejected';
        incentive.processedBy = req.user.id;
        incentive.processedAt = new Date();
        await incentive.save();

        res.status(200).json({
            success: true,
            message: 'Deposit incentive rejected successfully',
            incentive
        });

    } catch (error) {
        console.error('Reject Deposit Incentive error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while rejecting deposit incentive.'
        });
    }
};



// @desc    Get BOTX incentive requests
// @route   GET /api/admin/wallet-withdrawals/botx-incentives
// @access  Private (Admin)
exports.getBotxIncentives = async (req, res) => {
    try {
        const { status } = req.query;

        const query = {};
        if (status && status !== 'all') query.status = status;

        const incentives = await BotxIncentive.find(query)
            .populate('beneficiaryUserId', 'firstname lastname email')
            .populate('copierUserId', 'firstname lastname email')
            .populate('copierAccountId', 'mt5Account balance')
            .populate('botxRequestId', 'algorithmName')
            .sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            incentives
        });
    } catch (error) {
        console.error('Get BOTX Incentives error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while fetching BOTX incentives.'
        });
    }
};

// @desc    Approve BOTX incentive
// @route   PUT /api/admin/wallet-withdrawals/botx-incentives/:id/approve
// @access  Private (Admin)
exports.approveBotxIncentive = async (req, res) => {
    try {
        const { id } = req.params;

        const incentive = await BotxIncentive.findById(id);
        if (!incentive) {
            return res.status(404).json({
                success: false,
                message: 'BOTX incentive not found'
            });
        }

        if (incentive.status !== 'pending') {
            return res.status(400).json({
                success: false,
                message: 'Only pending incentives can be approved'
            });
        }

        // Get or create wallet for beneficiary
        let wallet = await Wallet.findOne({ userId: incentive.beneficiaryUserId });
        if (!wallet) {
            wallet = await Wallet.create({
                userId: incentive.beneficiaryUserId,
                depositIncentiveBalance: 0,
                tradeProfitIncentiveBalance: 0,
                botxIncentiveBalance: 0
            });
        }

        // Add incentive to wallet
        wallet.botxIncentiveBalance += incentive.incentiveAmount;
        await wallet.save();

        // Update incentive status
        incentive.status = 'approved';
        incentive.processedBy = req.user.id;
        incentive.processedAt = new Date();
        await incentive.save();

        res.status(200).json({
            success: true,
            message: 'BOTX incentive approved successfully',
            incentive
        });

    } catch (error) {
        console.error('Approve BOTX Incentive error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while approving BOTX incentive.'
        });
    }
};

// @desc    Reject BOTX incentive
// @route   PUT /api/admin/wallet-withdrawals/botx-incentives/:id/reject
// @access  Private (Admin)
exports.rejectBotxIncentive = async (req, res) => {
    try {
        const { id } = req.params;

        const incentive = await BotxIncentive.findById(id)
            .populate('copierAccountId');

        if (!incentive) {
            return res.status(404).json({
                success: false,
                message: 'BOTX incentive not found'
            });
        }

        if (incentive.status !== 'pending') {
            return res.status(400).json({
                success: false,
                message: 'Only pending incentives can be rejected'
            });
        }

        // Refund the BOTX fee back to copier's account
        const account = await Account.findById(incentive.copierAccountId);

        if (account) {
            account.balance += incentive.incentiveAmount;
            await account.save();
        }

        // Update incentive status
        incentive.status = 'rejected';
        incentive.processedBy = req.user.id;
        incentive.processedAt = new Date();
        await incentive.save();

        res.status(200).json({
            success: true,
            message: 'BOTX incentive rejected and fee refunded successfully',
            incentive
        });

    } catch (error) {
        console.error('Reject BOTX Incentive error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while rejecting BOTX incentive.'
        });
    }
};