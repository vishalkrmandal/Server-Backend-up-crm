const Wallet = require('../../models/Wallet');
const WalletWithdrawal = require('../../models/WalletWithdrawal');
const DepositIncentive = require('../../models/DepositIncentive');
const Profile = require('../../models/client/Profile');
const User = require('../../models/User');
const BotxIncentive = require('../../models/BotxIncentive');
const TradeProfitIncentive = require('../../models/TradeProfitIncentive');


// @desc    Get user profile details for wallet withdrawal
// @route   GET /api/wallet/profile-details
// @access  Private (Client)
exports.getProfileDetails = async (req, res) => {
    try {
        const userId = req.user.id;

        // Get user's profile with bank and wallet details
        const profile = await Profile.findOne({ user: userId });
        const user = await User.findById(userId, 'firstname lastname email');

        if (!profile) {
            console.warn(`Profile not found for user: ${userId}`);
        }

        const profileData = {
            user: {
                firstname: user.firstname,
                lastname: user.lastname,
                email: user.email
            },
            bankDetails: profile?.bankDetails || {},
            walletDetails: profile?.walletDetails || {},
            profileIncomplete: !profile
        };

        res.status(200).json({
            success: true,
            profile: profileData,
            ...((!profile) && { warning: 'Profile not found. Please complete your profile to enable withdrawals.' })
        });

    } catch (error) {
        console.error('Get Profile Details error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while fetching profile details.'
        });
    }
};


// @desc    Get wallet balance
// @route   GET /api/wallet/balance
// @access  Private (Client)
exports.getWalletBalance = async (req, res) => {
    try {
        let wallet = await Wallet.findOne({ userId: req.user.id });

        // Create wallet if it doesn't exist
        if (!wallet) {
            wallet = await Wallet.create({
                userId: req.user.id,
                depositIncentiveBalance: 0,
                tradeProfitIncentiveBalance: 0,
                botxIncentiveBalance: 0
            });
        }

        res.status(200).json({
            success: true,
            wallet
        });
    } catch (error) {
        console.error('Get Wallet Balance error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while fetching wallet balance.'
        });
    }
};

// @desc    Request wallet withdrawal
// @route   POST /api/wallet/withdraw
// @access  Private (Client)
exports.requestWithdrawal = async (req, res) => {
    try {
        const { walletType, amount, withdrawalMethod, bankDetails, walletDetails } = req.body;

        // Validate inputs
        if (!walletType || !amount || !withdrawalMethod) {
            return res.status(400).json({
                success: false,
                message: 'Missing required fields'
            });
        }

        // Get user's wallet
        const wallet = await Wallet.findOne({ userId: req.user.id });
        if (!wallet) {
            return res.status(404).json({
                success: false,
                message: 'Wallet not found'
            });
        }

        // Check balance based on wallet type
        let availableBalance = 0;
        switch (walletType) {
            case 'depositIncentive':
                availableBalance = wallet.depositIncentiveBalance;
                break;
            case 'tradeProfitIncentive':
                availableBalance = wallet.tradeProfitIncentiveBalance;
                break;
            case 'botxIncentive':
                availableBalance = wallet.botxIncentiveBalance;
                break;
            default:
                return res.status(400).json({
                    success: false,
                    message: 'Invalid wallet type'
                });
        }

        // Check if sufficient balance
        if (amount > availableBalance) {
            return res.status(400).json({
                success: false,
                message: 'Insufficient balance'
            });
        }

        // Check for pending withdrawals
        const pendingWithdrawal = await WalletWithdrawal.findOne({
            userId: req.user.id,
            walletType,
            status: 'pending'
        });

        if (pendingWithdrawal) {
            return res.status(400).json({
                success: false,
                message: 'You already have a pending withdrawal request for this wallet'
            });
        }

        // Create withdrawal request
        const withdrawal = await WalletWithdrawal.create({
            userId: req.user.id,
            walletType,
            amount,
            withdrawalMethod,
            bankDetails: withdrawalMethod === 'bank' ? bankDetails : undefined,
            walletDetails: withdrawalMethod === 'wallet' ? walletDetails : undefined,
            status: 'pending'
        });

        res.status(201).json({
            success: true,
            message: 'Withdrawal request submitted successfully',
            withdrawal
        });

    } catch (error) {
        console.error('Request Withdrawal error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while processing withdrawal request.'
        });
    }
};

// @desc    Get withdrawal history
// @route   GET /api/wallet/withdrawals
// @access  Private (Client)
exports.getWithdrawalHistory = async (req, res) => {
    try {
        const withdrawals = await WalletWithdrawal.find({ userId: req.user.id })
            .sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            withdrawals
        });
    } catch (error) {
        console.error('Get Withdrawal History error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while fetching withdrawal history.'
        });
    }
};

// @desc    Get deposit incentive transactions
// @route   GET /api/wallet/deposit-incentives
// @access  Private (Client)
exports.getDepositIncentives = async (req, res) => {
    try {
        const incentives = await DepositIncentive.find({
            beneficiaryUserId: req.user.id
        })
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

// @desc    Get BOTX incentive transactions
// @route   GET /api/wallet/botx-incentives
// @access  Private (Client)
exports.getBotxIncentives = async (req, res) => {
    try {

        const incentives = await BotxIncentive.find({
            beneficiaryUserId: req.user.id
        })
            .populate('copierUserId', 'firstname lastname email')
            .populate('copierAccountId', 'mt5Account')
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


// @desc    Get trade profit incentive transactions
// @route   GET /api/wallet/trade-profit-incentives
// @access  Private (Client)
exports.getTradeProfitIncentives = async (req, res) => {
    try {

        const incentives = await TradeProfitIncentive.find({
            beneficiaryUserId: req.user.id
        })
            .populate('traderUserId', 'firstname lastname email')
            .sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            incentives
        });
    } catch (error) {
        console.error('Get Trade Profit Incentives error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while fetching trade profit incentives.'
        });
    }
};