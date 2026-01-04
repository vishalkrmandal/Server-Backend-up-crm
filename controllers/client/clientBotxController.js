const Botx = require('../../models/Botx');
const Account = require('../../models/client/Account');
const User = require('../../models/User');
const axios = require('axios');

const COPY_API_URL = process.env.COPY_API_URL || 'https://copyapi.infoapi.biz';

// @desc    Get algorithm configurations
// @route   GET /api/Botx/algorithms
// @access  Private (Client)
exports.getAlgorithms = async (req, res) => {
    try {
        const algorithms = [
            {
                id: 'cognix',
                name: 'Cognix Algorithm',
                minimumDeposit: 100,
                description: 'Minimum Deposit 100$ Minimum Profit 5%.'
                // description: 'Zero Stress. Steady Profits.'
            },

            {
                id: 'velnix',
                name: 'Velnix Algorithm',
                minimumDeposit: 1100,
                description: 'Minimum Deposit 1100$ Minimum Profit 6%'
                // description: 'Balanced Moves. Better Returns.'
            },
            {
                id: 'fironix',
                name: 'Fironix Algorithm',
                minimumDeposit: 5000,
                description: 'Minimum Deposit 5000$ Minimum Profit 7%'
                // description: 'Bold Trades. Bigger gains.'
            }
        ];

        res.status(200).json({
            success: true,
            data: algorithms
        });
    } catch (error) {
        console.error('Get algorithms error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// @desc    Create Botx request
// @route   POST /api/Botx/request
// @access  Private (Client)
exports.createBotxRequest = async (req, res) => {
    try {
        const { tradingAccountId, algorithmType } = req.body;

        // Validate required fields
        if (!tradingAccountId || !algorithmType) {
            return res.status(400).json({
                success: false,
                message: 'Trading account and algorithm type are required'
            });
        }

        // Check if user already has a pending or approved request
        const existingBot = await Botx.findOne({
            user: req.user.id,
            status: { $in: ['pending', 'approved'] }
        });

        if (existingBot) {
            return res.status(400).json({
                success: false,
                message: `You already have a ${existingBot.status} BOTX request. Please wait for it to be processed or cancel it first.`
            });
        }

        // Verify trading account belongs to user
        const account = await Account.findOne({
            _id: tradingAccountId,
            user: req.user.id
        });

        if (!account) {
            return res.status(404).json({
                success: false,
                message: 'Trading account not found'
            });
        }

        // Algorithm configurations
        const algorithmConfigs = {
            cognix: {
                name: 'Cognix Algorithm',
                minimumDeposit: 100
            },
            velnix: {
                name: 'Velnix Algorithm',
                minimumDeposit: 1100
            },
            fironix: {
                name: 'Fironix Algorithm',
                minimumDeposit: 5000
            }
        };

        const algorithmConfig = algorithmConfigs[algorithmType];
        if (!algorithmConfig) {
            return res.status(400).json({
                success: false,
                message: 'Invalid algorithm type'
            });
        }

        // Check if account balance meets minimum deposit requirement
        if (account.balance < algorithmConfig.minimumDeposit) {
            return res.status(400).json({
                success: false,
                message: `Insufficient balance. Minimum deposit required: $${algorithmConfig.minimumDeposit}`
            });
        }

        // Create Botx request
        const BotxRequest = await Botx.create({
            user: req.user.id,
            tradingAccount: tradingAccountId,
            mt5Account: account.mt5Account,
            algorithmType,
            algorithmName: algorithmConfig.name,
            minimumDeposit: algorithmConfig.minimumDeposit,
            status: 'pending'
        });

        // Populate user and account data
        await BotxRequest.populate([
            { path: 'user', select: 'firstname lastname email' },
            { path: 'tradingAccount', select: 'mt5Account accountType balance' }
        ]);

        res.status(201).json({
            success: true,
            message: 'Botx request submitted successfully',
            data: BotxRequest
        });
    } catch (error) {
        console.error('Create Botx request error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// @desc    Get user's Botx requests
// @route   GET /api/Botx/my-requests
// @access  Private (Client)
exports.getMyBotxRequests = async (req, res) => {
    try {
        const requests = await Botx.find({ user: req.user.id })
            .populate('tradingAccount', 'mt5Account accountType balance')
            .populate('botxMaster', 'masterAccount algorithmType')
            .sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            count: requests.length,
            data: requests
        });
    } catch (error) {
        console.error('Get my Botx requests error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// @desc    Get active Botx configuration
// @route   GET /api/Botx/active
// @access  Private (Client)
exports.getActiveBotx = async (req, res) => {
    try {
        const activeBot = await Botx.findOne({
            user: req.user.id,
            status: 'approved',
            isActive: true
        })
            .populate('tradingAccount', 'mt5Account accountType balance')
            .populate('botxMaster', 'masterAccount algorithmType')
            .sort({ approvedAt: -1 });

        res.status(200).json({
            success: true,
            data: activeBot
        });
    } catch (error) {
        console.error('Get active Botx error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// @desc    Cancel Botx request
// @route   DELETE /api/Botx/request/:id
// @access  Private (Client)
exports.cancelBotxRequest = async (req, res) => {
    try {
        const request = await Botx.findOne({
            _id: req.params.id,
            user: req.user.id,
            status: 'pending'
        });

        if (!request) {
            return res.status(404).json({
                success: false,
                message: 'Pending request not found'
            });
        }

        await request.deleteOne();

        res.status(200).json({
            success: true,
            message: 'Request cancelled successfully'
        });
    } catch (error) {
        console.error('Cancel Botx request error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// @desc    Get BOTX accounts summary for user
// @route   GET /api/Botx/summary
// @access  Private (Client)
exports.getBotxSummary = async (req, res) => {
    try {
        // Get all approved BOTX requests for user with their MT5 accounts
        const botxAccounts = await Botx.find({
            user: req.user.id,
            status: 'approved'
        }).populate('tradingAccount', 'mt5Account balance equity')
            .populate('botxMaster', 'masterAccount algorithmType');

        // If no BOTX accounts, return empty summary
        if (botxAccounts.length === 0) {
            return res.status(200).json({
                success: true,
                data: {
                    totalAccounts: 0,
                    totalBalance: 0,
                    totalProfit: 0,
                    dailyProfit: 0,
                    masters: []
                }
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

        // Calculate statistics from API response
        let totalAccounts = 0;
        let totalBalance = 0;
        let totalProfit = 0;
        let dailyProfit = 0;

        masterAccounts.forEach(master => {
            if (master.copiers && Array.isArray(master.copiers)) {
                master.copiers.forEach(copier => {
                    totalAccounts++;
                    totalBalance += copier.balance || 0;
                    totalProfit += copier.totalProfit || 0;

                    // Calculate daily profit (last 24 hours)
                    if (copier.created_at) {
                        const hoursDiff = (Date.now() - new Date(copier.created_at).getTime()) / (1000 * 60 * 60);
                        if (hoursDiff <= 24) {
                            dailyProfit += copier.todayProfit || 0;
                        }
                    }
                });
            }
        });

        // Map master accounts with additional info from our database
        const mastersWithDetails = masterAccounts.map(master => {
            // Find corresponding BOTX records for this master
            const masterBotxAccounts = botxAccounts.filter(botx =>
                master.copiers.some(copier => copier.login === parseInt(botx.mt5Account))
            );

            return {
                ...master,
                algorithmType: masterBotxAccounts[0]?.botxMaster?.algorithmType || 'unknown',
                botxMasterAccount: masterBotxAccounts[0]?.botxMaster?.masterAccount || master.login,
                isActive: masterBotxAccounts.some(botx => botx.isActive)
            };
        });

        res.status(200).json({
            success: true,
            data: {
                totalAccounts,
                totalBalance,
                totalProfit,
                dailyProfit,
                masters: mastersWithDetails
            }
        });
    } catch (error) {
        console.error('Get BOTX summary error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};