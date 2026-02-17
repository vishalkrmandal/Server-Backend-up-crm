// Backend\controllers\client\withdrawalClientController.js

const Withdrawal = require('../../models/Withdrawal');
const Account = require('../../models/client/Account');
const Profile = require('../../models/client/Profile');
const { createAndSendWithdrawalOTP, verifyOTPByKey } = require('./otpController');
const Deposit = require('../../models/Deposit');
const User = require('../../models/User');
const { metaApi } = require('../../api/metaApi');
require('dotenv').config();

const WITHDRAWAL_FEE = 1;

// Create new withdrawal request
exports.createWithdrawal = async (req, res, next) => {
    try {
        const {
            accountId,
            amount,
            paymentMethod,
            bankDetails,
            eWalletDetails,
            // Phase 2 fields only
            otp,
            otpKey
        } = req.body;

        console.log('Withdrawal request body:', req.body);

        // ── 1. Basic field validation ─────────────────────────────────────
        if (!accountId || !amount || !paymentMethod) {
            return res.status(400).json({
                success: false,
                message: 'Account, amount and payment method are required'
            });
        }

        if (amount <= 0) {
            return res.status(400).json({
                success: false,
                message: 'Amount must be greater than 0'
            });
        }

        if (amount < 2) {
            return res.status(400).json({
                success: false,
                message: 'Minimum withdrawal amount is $2 (includes $1 processing fee)'
            });
        }

        // ── 2. Verify account exists and belongs to user ──────────────────
        const account = await Account.findOne({
            _id: accountId,
            user: req.user.id
        });

        if (!account) {
            return res.status(404).json({
                success: false,
                message: 'Account not found or does not belong to you'
            });
        }

        // ── 3. Check balance ──────────────────────────────────────────────
        const totalDeduction = amount; // full amount including fee
        const amountToReceive = amount - WITHDRAWAL_FEE;

        if (totalDeduction > account.balance) {
            return res.status(400).json({
                success: false,
                message: 'Withdrawal amount exceeds available balance'
            });
        }

        // ── 4. Check for existing pending withdrawal on this account ──────
        const existingPendingWithdrawal = await Withdrawal.findOne({
            account: accountId,
            status: 'Pending'
        });

        if (existingPendingWithdrawal) {
            return res.status(400).json({
                success: false,
                message: 'You already have a pending withdrawal request for this account. Please wait for it to be processed.',
                hasPendingWithdrawal: true
            });
        }

        // ── 5. KYC check ──────────────────────────────────────────────────
        const profile = await Profile.findOne({ user: req.user.id });
        if (!profile || profile.kycStatus !== 'verified') {
            return res.status(403).json({
                success: false,
                message: 'KYC verification is required to process withdrawals. Please complete your KYC verification first.',
                kycRequired: true
            });
        }

        // ── 6. Open trades check ──────────────────────────────────────────
        const tradesResponse = await metaApi.get(`/GetOpenTradeByAccount`, {
            params: {
                Manager_Index: process.env.Manager_Index,
                MT5Accont: account.mt5Account
            }
        });

        if (tradesResponse.data.status !== 'error') {
            return res.status(400).json({
                success: false,
                message: 'Cannot process withdrawal. You have open trades on this account. Please close all trades before withdrawing funds.',
                hasOpenTrades: true
            });
        }

        // ─────────────────────────────────────────────────────────────────
        //  All validations passed.
        //  Now decide: Phase 1 (send OTP) or Phase 2 (verify OTP + create)
        // ─────────────────────────────────────────────────────────────────

        // ── PHASE 1: No OTP provided → send OTP and wait ─────────────────
        if (!otp || !otpKey) {
            const user = await User.findById(req.user.id);

            const newOtpKey = await createAndSendWithdrawalOTP({
                userId: req.user.id,
                account,
                amount,
                paymentMethod,
                userEmail: user.email,
                userFirstname: user.firstname
            });

            return res.status(200).json({
                success: true,
                otpRequired: true,
                otpKey: newOtpKey,
                message: 'OTP sent to your registered email address',
                expiresIn: 300
            });
        }

        // ── PHASE 2: OTP provided → verify it ────────────────────────────
        const verifyResult = verifyOTPByKey(otpKey, otp, req.user.id);

        if (!verifyResult.success) {
            return res.status(400).json({
                success: false,
                message: verifyResult.message,
                remainingAttempts: verifyResult.remainingAttempts,
                // Tell frontend to reset OTP flow if expired or max attempts hit
                resetOtpFlow: verifyResult.message.includes('expired') ||
                    verifyResult.message.includes('attempts')
            });
        }

        // ── OTP verified — create withdrawal record ───────────────────────
        const user = await User.findById(req.user.id).select('email');

        const withdrawal = await Withdrawal.create({
            user: req.user.id,
            account: accountId,
            accountNumber: account.mt5Account,
            accountType: account.accountType,
            amount: totalDeduction,
            amountToReceive,
            processingFee: WITHDRAWAL_FEE,
            paymentMethod,
            bankDetails: paymentMethod === 'bank' ? bankDetails : undefined,
            eWalletDetails: ['usdt', 'ethereum', 'bitcoin', 'tron', 'skrill', 'neteller']
                .includes(paymentMethod) ? eWalletDetails : undefined,
            status: 'Pending',
            // ── OTP audit fields (server-set only, never from client) ─────
            otpVerified: true,
            otpVerifiedAt: new Date(),
            otpEmailSentTo: user.email
        });

        // ── Populate for notifications (same as original) ─────────────────
        await withdrawal.populate([
            { path: 'user', select: 'firstname lastname email' },
            { path: 'account', select: 'mt5Account' }
        ]);

        // ── Trigger notifications (same as original) ──────────────────────
        if (req.notificationTriggers) {
            await req.notificationTriggers.handleWithdrawalStatusChange(
                withdrawal.toObject(),
                null
            );
        }

        // ── Notify admin via socket ───────────────────────────────────────
        const io = req.app.get('io');
        if (io) {
            io.emit('new_withdrawal', {
                withdrawalId: withdrawal._id,
                userId: req.user.id,
                amount: withdrawal.amount
            });
        }

        return res.status(201).json({
            success: true,
            data: withdrawal
        });

    } catch (error) {
        console.error('Error in createWithdrawal:', error);
        next(error);
    }
};

// Get all withdrawals (admin)
exports.getWithdrawals = async (req, res, next) => {
    try {
        const withdrawals = await Withdrawal.find()
            .populate('user', 'name email')
            .populate('account', 'mt5Account accountType balance')
            .sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            count: withdrawals.length,
            data: withdrawals
        });
    } catch (error) {
        next(error);
    }
};

// Get withdrawals by user
exports.getWithdrawalsByUser = async (req, res, next) => {
    try {
        const withdrawals = await Withdrawal.find({ user: req.user.id })
            .populate('account', 'mt5Account accountType balance')
            .sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            count: withdrawals.length,
            data: withdrawals
        });
    } catch (error) {
        next(error);
    }
};

// Get withdrawals by account
exports.getWithdrawalsByAccount = async (req, res, next) => {
    try {
        const withdrawals = await Withdrawal.find({
            user: req.user.id,
            account: req.params.accountId
        }).sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            count: withdrawals.length,
            data: withdrawals
        });
    } catch (error) {
        next(error);
    }
};

// Get withdrawal by ID
exports.getWithdrawalById = async (req, res, next) => {
    try {
        const withdrawal = await Withdrawal.findById(req.params.id)
            .populate('user', 'name email')
            .populate('account', 'mt5Account accountType balance');

        if (!withdrawal) {
            return res.status(404).json({
                success: false,
                message: 'Withdrawal not found'
            });
        }

        // Check if user is authorized
        if (withdrawal.user._id.toString() !== req.user.id && req.user.role !== 'admin') {
            return res.status(401).json({
                success: false,
                message: 'Not authorized to access this withdrawal'
            });
        }

        res.status(200).json({
            success: true,
            data: withdrawal
        });
    } catch (error) {
        next(error);
    }
};


// Get last used withdrawal method for a user
exports.getLastWithdrawalMethod = async (req, res, next) => {
    try {

        const Profile = require('../../models/client/Profile'); // Adjust path as needed
        const profile = await Profile.findOne({ user: req.user.id });

        if (profile && (profile.bankDetails || profile.walletDetails)) {
            // Return profile-based payment methods
            let paymentMethods = [];

            // Add bank details if available
            if (profile.bankDetails && profile.bankDetails.bankName) {
                paymentMethods.push({
                    type: 'bank',
                    details: {
                        ...profile.bankDetails,
                        ifscCode: profile.bankDetails.ifscSwiftCode
                    }
                });
            }

            // Add wallet details if available
            if (profile.walletDetails) {
                const wallets = [];
                if (profile.walletDetails.tetherWalletAddress) {
                    wallets.push({
                        type: 'usdt',
                        name: 'USDT',
                        address: profile.walletDetails.tetherWalletAddress
                    });
                }
                if (profile.walletDetails.ethWalletAddress) {
                    wallets.push({
                        type: 'ethereum',
                        name: 'Ethereum',
                        address: profile.walletDetails.ethWalletAddress
                    });
                }
                if (profile.walletDetails.trxWalletAddress) {
                    wallets.push({
                        type: 'tron',
                        name: 'TRON',
                        address: profile.walletDetails.trxWalletAddress
                    });
                }
                // Add bitcoin if you have it in profile
                // if (profile.walletDetails.bitcoinWalletAddress) {
                //     wallets.push({
                //         type: 'bitcoin',
                //         name: 'Bitcoin',
                //         address: profile.walletDetails.bitcoinWalletAddress
                //     });
                // }

                if (wallets.length > 0) {
                    paymentMethods.push({
                        type: 'ewallet',
                        wallets: wallets
                    });
                }
            }
            console.log('Returning profile payment methods:', paymentMethods);
            return res.status(200).json({
                success: true,
                data: {
                    source: 'profile',
                    paymentMethods: paymentMethods
                }
            });
        }

        // If no profile details, fall back to last withdrawal method
        const lastWithdrawal = await Withdrawal.findOne({ user: req.user.id })
            .sort({ createdAt: -1 });

        if (!lastWithdrawal) {
            return res.status(200).json({
                success: true,
                data: null
            });
        }

        // Return relevant payment details based on method
        let paymentDetails = {};

        if (lastWithdrawal.paymentMethod === 'bank') {
            paymentDetails = lastWithdrawal.bankDetails;
        } else if (lastWithdrawal.paymentMethod === 'skrill' || lastWithdrawal.paymentMethod === 'neteller') {
            paymentDetails = lastWithdrawal.eWalletDetails;
        }

        res.status(200).json({
            success: true,
            data: {
                source: 'withdrawal',
                paymentMethod: lastWithdrawal.paymentMethod,
                paymentDetails
            }
        });
    } catch (error) {
        next(error);
    }
};