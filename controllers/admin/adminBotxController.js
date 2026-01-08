const Botx = require('../../models/Botx');
const BotxMaster = require('../../models/BotxMaster');
const User = require('../../models/User');
const Account = require('../../models/client/Account');
const BotxIncentive = require('../../models/BotxIncentive');
const axios = require('axios');
const FormData = require('form-data');

const COPY_API_URL = process.env.COPY_API_URL || 'https://copyapi.infoapi.biz';

// @desc    Get all Botx requests
// @route   GET /api/admin/Botx/requests
// @access  Private (Admin)
exports.getAllBotxRequests = async (req, res) => {
    try {
        const { status, page = 1, limit = 10 } = req.query;

        // Build query
        const query = {};
        if (status && ['pending', 'approved', 'rejected'].includes(status)) {
            query.status = status;
        }

        const skip = (page - 1) * limit;

        const requests = await Botx.find(query)
            .populate('user', 'firstname lastname email')
            .populate('tradingAccount', 'mt5Account accountType balance')
            .populate('approvedBy', 'firstname lastname email')
            .populate('rejectedBy', 'firstname lastname email')
            .populate('botxMaster', 'masterAccount algorithmType')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(parseInt(limit));

        const total = await Botx.countDocuments(query);

        res.status(200).json({
            success: true,
            count: requests.length,
            total,
            currentPage: parseInt(page),
            totalPages: Math.ceil(total / limit),
            data: requests
        });
    } catch (error) {
        console.error('Get all Botx requests error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// @desc    Get single Botx request
// @route   GET /api/admin/Botx/requests/:id
// @access  Private (Admin)
exports.getBotxRequest = async (req, res) => {
    try {
        const request = await Botx.findById(req.params.id)
            .populate('user', 'firstname lastname email phone')
            .populate('tradingAccount', 'mt5Account accountType balance equity')
            .populate('approvedBy', 'firstname lastname email')
            .populate('rejectedBy', 'firstname lastname email')
            .populate('botxMaster', 'masterAccount algorithmType');

        if (!request) {
            return res.status(404).json({
                success: false,
                message: 'Botx request not found'
            });
        }

        res.status(200).json({
            success: true,
            data: request
        });
    } catch (error) {
        console.error('Get Botx request error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// @desc    Approve Botx request
// @route   PUT /api/admin/Botx/requests/:id/approve
// @access  Private (Admin)
exports.approveBotxRequest = async (req, res) => {
    try {
        const { masterAccountId } = req.body;

        if (!masterAccountId) {
            return res.status(400).json({
                success: false,
                message: 'BOTX Master account is required'
            });
        }

        // Verify master account exists
        const masterAccount = await BotxMaster.findById(masterAccountId);

        if (!masterAccount) {
            return res.status(404).json({
                success: false,
                message: 'BOTX Master account not found'
            });
        }

        const request = await Botx.findById(req.params.id)
            .populate('tradingAccount', 'balance')
            .populate('user', 'firstname lastname email');

        if (!request) {
            return res.status(404).json({
                success: false,
                message: 'Botx request not found'
            });
        }

        if (request.status !== 'pending') {
            return res.status(400).json({
                success: false,
                message: `Request is already ${request.status}`
            });
        }

        // Verify algorithm type matches
        if (masterAccount.algorithmType !== request.algorithmType) {
            return res.status(400).json({
                success: false,
                message: 'Selected master account algorithm type does not match request'
            });
        }

        // Check if account has sufficient balance for BOTX fee
        const BOTX_FEE = 30;
        const account = await Account.findById(request.tradingAccount);

        if (!account) {
            return res.status(404).json({
                success: false,
                message: 'Trading account not found'
            });
        }

        if (account.balance < BOTX_FEE) {
            return res.status(400).json({
                success: false,
                message: `Insufficient balance. BOTX activation requires $${BOTX_FEE}`
            });
        }

        // Get the user who owns the master MT5 account from Account table
        const masterMT5Account = await Account.findOne({
            mt5Account: masterAccount.masterAccount  // masterAccount.masterAccount is '251206472'
        });

        if (!masterMT5Account) {
            return res.status(404).json({
                success: false,
                message: 'Master MT5 account not found in accounts table'
            });
        }

        // Get the user who owns this MT5 account
        const masterAccountOwner = await User.findById(masterMT5Account.user);

        if (!masterAccountOwner) {
            return res.status(404).json({
                success: false,
                message: 'Master account owner not found'
            });
        }

        // Deduct BOTX fee from copier's trading account
        account.balance -= BOTX_FEE;
        await account.save();

        // Create BOTX incentive record
        const botxIncentive = await BotxIncentive.create({
            beneficiaryUserId: masterAccountOwner._id,
            copierUserId: request.user._id,
            botxRequestId: request._id,
            copierAccountId: account._id,
            incentiveAmount: BOTX_FEE,
            status: 'pending'
        });

        // Deactivate any other active bots for this user
        await Botx.updateMany(
            {
                user: request.user,
                _id: { $ne: request._id },
                status: 'approved',
                isActive: true
            },
            {
                isActive: false
            }
        );

        // Add copier to master account via Copy API using FormData
        try {
            const formData = new FormData();
            formData.append('userId', process.env.User_Id);
            formData.append('mt5Account', request.mt5Account);
            formData.append('masterAccount', masterAccount.masterAccount);
            formData.append('min_invest', request.minimumDeposit.toString());

            const response = await axios.post(
                `${COPY_API_URL}/api/addAccountToMasterByCheckingBalance`,
                formData,
                {
                    headers: {
                        ...formData.getHeaders()
                    }
                }
            );

            // Check if external API returned error
            if (response.data.error) {
                // Rollback balance deduction
                account.balance += BOTX_FEE;
                await account.save();

                // Delete incentive record
                await BotxIncentive.findByIdAndDelete(botxIncentive._id);

                return res.status(400).json({
                    success: false,
                    message: response.data.message || 'Failed to link account to BOTX master'
                });
            }
        } catch (error) {
            console.error('Error adding copier to master:', error);

            // Rollback balance deduction
            account.balance += BOTX_FEE;
            await account.save();

            // Delete incentive record
            await BotxIncentive.findByIdAndDelete(botxIncentive._id);

            // Handle external API errors
            if (error.response && error.response.data) {
                return res.status(400).json({
                    success: false,
                    message: error.response.data.message || 'Failed to link account to BOTX master'
                });
            }

            return res.status(500).json({
                success: false,
                message: 'Failed to link account to BOTX master'
            });
        }

        // Update request
        request.status = 'approved';
        request.isActive = true;
        request.botxMaster = masterAccountId;
        request.approvedBy = req.user.id;
        request.approvedAt = new Date();
        request.botxFeeDeducted = BOTX_FEE;
        request.botxIncentiveId = botxIncentive._id;
        await request.save();

        // Populate data
        await request.populate([
            { path: 'user', select: 'firstname lastname email' },
            { path: 'tradingAccount', select: 'mt5Account accountType balance' },
            { path: 'approvedBy', select: 'firstname lastname email' },
            { path: 'botxMaster', select: 'masterAccount algorithmType' }
        ]);

        res.status(200).json({
            success: true,
            message: `Botx request approved successfully. $${BOTX_FEE} BOTX fee deducted and incentive created.`,
            data: request,
            deductedAmount: BOTX_FEE,
            newAccountBalance: account.balance,
            botxIncentive: botxIncentive
        });
    } catch (error) {
        console.error('Approve Botx request error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// @desc    Reject Botx request
// @route   PUT /api/admin/Botx/requests/:id/reject
// @access  Private (Admin)
exports.rejectBotxRequest = async (req, res) => {
    try {
        const { reason } = req.body;

        if (!reason || reason.trim() === '') {
            return res.status(400).json({
                success: false,
                message: 'Rejection reason is required'
            });
        }

        const request = await Botx.findById(req.params.id);

        if (!request) {
            return res.status(404).json({
                success: false,
                message: 'Botx request not found'
            });
        }

        if (request.status !== 'pending') {
            return res.status(400).json({
                success: false,
                message: `Request is already ${request.status}`
            });
        }

        // Update request
        request.status = 'rejected';
        request.isActive = false;
        request.rejectionReason = reason;
        request.rejectedBy = req.user.id;
        request.rejectedAt = new Date();
        await request.save();

        // Populate data
        await request.populate([
            { path: 'user', select: 'firstname lastname email' },
            { path: 'tradingAccount', select: 'mt5Account accountType balance' },
            { path: 'rejectedBy', select: 'firstname lastname email' }
        ]);

        res.status(200).json({
            success: true,
            message: 'Botx request rejected successfully',
            data: request
        });
    } catch (error) {
        console.error('Reject Botx request error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// @desc    Deactivate Botx
// @route   PUT /api/admin/Botx/requests/:id/deactivate
// @access  Private (Admin)
exports.deactivateBotx = async (req, res) => {
    try {
        const request = await Botx.findById(req.params.id)
            .populate('botxMaster', 'masterAccount');

        if (!request) {
            return res.status(404).json({
                success: false,
                message: 'Botx request not found'
            });
        }

        if (request.status !== 'approved' || !request.isActive) {
            return res.status(400).json({
                success: false,
                message: 'Botx is not active'
            });
        }

        // Remove copier account via Copy API - MUST succeed
        const formData = new FormData();
        formData.append('mt5Account', request.mt5Account.toString());

        const response = await axios.post(
            `${COPY_API_URL}/api/deleteUserAccount`,
            formData,
            {
                headers: {
                    ...formData.getHeaders(),
                }
            }
        );

        if (response.data.message !== 'user accounts deleted.') {
            return res.status(400).json({
                success: false,
                message: 'Failed to unlink copier account from Copy API'
            });
        }

        // Only proceed with database update if API call succeeds
        request.isActive = false;
        await request.save();

        // Populate data
        await request.populate([
            { path: 'user', select: 'firstname lastname email' },
            { path: 'tradingAccount', select: 'mt5Account accountType balance' }
        ]);

        res.status(200).json({
            success: true,
            message: 'Botx deactivated successfully',
            data: request
        });
    } catch (error) {
        console.error('Deactivate Botx error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to deactivate Botx',
            error: error.message
        });
    }
};

// @desc    Get Botx statistics
// @route   GET /api/admin/Botx/statistics
// @access  Private (Admin)
exports.getBotxStatistics = async (req, res) => {
    try {
        const [pending, approved, rejected, total] = await Promise.all([
            Botx.countDocuments({ status: 'pending' }),
            Botx.countDocuments({ status: 'approved' }),
            Botx.countDocuments({ status: 'rejected' }),
            Botx.countDocuments()
        ]);

        const activeCount = await Botx.countDocuments({ status: 'approved', isActive: true });

        // Get algorithm distribution
        const algorithmDistribution = await Botx.aggregate([
            {
                $group: {
                    _id: '$algorithmType',
                    count: { $sum: 1 }
                }
            }
        ]);

        res.status(200).json({
            success: true,
            data: {
                total,
                pending,
                approved,
                rejected,
                active: activeCount,
                algorithmDistribution
            }
        });
    } catch (error) {
        console.error('Get Botx statistics error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// @desc    Create BOTX Master account
// @route   POST /api/admin/Botx/masters
// @access  Private (Admin)
exports.createBotxMaster = async (req, res) => {
    try {
        const { masterAccount, algorithmType } = req.body;

        if (!masterAccount || !algorithmType) {
            return res.status(400).json({
                success: false,
                message: 'Master account and algorithm type are required'
            });
        }

        // Check if master account already exists
        const existingMaster = await BotxMaster.findOne({ masterAccount });

        if (existingMaster) {
            return res.status(400).json({
                success: false,
                message: 'This master account already exists'
            });
        }

        const master = await BotxMaster.create({
            masterAccount,
            algorithmType,
            createdBy: req.user.id
        });

        await master.populate('createdBy', 'firstname lastname email');

        res.status(201).json({
            success: true,
            message: 'BOTX Master account created successfully',
            data: master
        });
    } catch (error) {
        console.error('Create BOTX Master error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// @desc    Get all BOTX Masters
// @route   GET /api/admin/Botx/masters
// @access  Private (Admin)
exports.getAllBotxMasters = async (req, res) => {
    try {
        const masters = await BotxMaster.find()
            .populate('createdBy', 'firstname lastname email')
            .sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            count: masters.length,
            data: masters
        });
    } catch (error) {
        console.error('Get BOTX Masters error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// @desc    Delete BOTX Master
// @route   DELETE /api/admin/Botx/masters/:id
// @access  Private (Admin)
exports.deleteBotxMaster = async (req, res) => {
    try {
        const master = await BotxMaster.findById(req.params.id);

        if (!master) {
            return res.status(404).json({
                success: false,
                message: 'BOTX Master not found'
            });
        }

        // Check if any active BOTX requests are using this master
        const activeBotx = await Botx.findOne({
            botxMaster: req.params.id,
            status: 'approved',
            isActive: true
        });

        if (activeBotx) {
            return res.status(400).json({
                success: false,
                message: 'Cannot delete master account with active BOTX requests'
            });
        }

        await master.deleteOne();

        res.status(200).json({
            success: true,
            message: 'BOTX Master deleted successfully'
        });
    } catch (error) {
        console.error('Delete BOTX Master error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// @desc    Get BOTX accounts summary (like copier page)
// @route   GET /api/admin/Botx/accounts-summary
// @access  Private (Admin)
exports.getBotxAccountsSummary = async (req, res) => {
    try {
        // Get all approved BOTX accounts
        const botxAccounts = await Botx.find({
            status: 'approved'
        }).populate([
            { path: 'user', select: 'firstname lastname email' },
            { path: 'tradingAccount', select: 'mt5Account balance equity' },
            { path: 'botxMaster', select: 'masterAccount algorithmType' }
        ]);

        // If no BOTX accounts, return empty summary
        if (botxAccounts.length === 0) {
            return res.status(200).json({
                success: true,
                data: []
            });
        }

        // Extract MT5 account numbers
        const copierAccounts = botxAccounts
            .map(botx => parseInt(botx.mt5Account))
            .filter(account => !isNaN(account));

        // Fetch data from Copy API
        const response = await axios.post(`${COPY_API_URL}/api/getAllCopierDetailsByAccouts`, {
            copiers: copierAccounts
        });

        if (response.data.status !== 'success') {
            return res.status(400).json({
                success: false,
                message: 'Failed to fetch BOTX account details from Copy API'
            });
        }

        const masterAccounts = response.data.masterAccounts || [];

        // Enhance master accounts data with user info from our database
        const summaryData = masterAccounts.map(master => {
            // Find all BOTX records for copiers under this master
            const masterCopiers = master.copiers.map(copier => {
                const botxRecord = botxAccounts.find(
                    botx => parseInt(botx.mt5Account) === copier.login
                );

                return {
                    ...copier,
                    user: botxRecord?.user ? {
                        firstname: botxRecord.user.firstname,
                        lastname: botxRecord.user.lastname,
                        email: botxRecord.user.email
                    } : null,
                    isActive: botxRecord?.isActive || false,
                    botxMasterAccount: botxRecord?.botxMaster?.masterAccount || master.login,
                    algorithmType: botxRecord?.botxMaster?.algorithmType || 'unknown'
                };
            });

            // Get algorithm type from first copier's BOTX record
            const firstBotx = botxAccounts.find(
                botx => master.copiers.some(copier => copier.login === parseInt(botx.mt5Account))
            );

            return {
                login: master.login,
                name: master.name,
                commission: master.commission,
                algorithmType: firstBotx?.botxMaster?.algorithmType || 'unknown',
                created_at: master.created_at,
                total_profit: master.total_profit,
                total_commission: master.total_commission,
                copiers_count: master.copiers_count,
                copiers: masterCopiers
            };
        });

        res.status(200).json({
            success: true,
            data: summaryData
        });
    } catch (error) {
        console.error('Get BOTX accounts summary error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};