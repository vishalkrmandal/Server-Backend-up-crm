const Botx = require('../../models/Botx');
const Account = require('../../models/client/Account');
const User = require('../../models/User');

// @desc    Get algorithm configurations
// @route   GET /api/Botx/algorithms
// @access  Private (Client)
exports.getAlgorithms = async (req, res) => {
    try {
        const algorithms = [
            {
                id: 'cognix',
                name: 'Cognix Algorithm',
                minimumDeposit: 500,
                description: 'Zero Stress. Steady Profits.'
            },
            {
                id: 'velnix',
                name: 'Velnix Algorithm',
                minimumDeposit: 500,
                description: 'Balanced Moves. Better Returns.'
            },
            {
                id: 'fironix',
                name: 'Fironix Algorithm',
                minimumDeposit: 2000,
                description: 'Bold Trades. Bigger gains.'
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

        // Check if account already has an active or pending bot
        const existingBot = await Botx.findOne({
            tradingAccount: tradingAccountId,
            status: { $in: ['pending', 'approved'] }
        });

        if (existingBot) {
            return res.status(400).json({
                success: false,
                message: `You already have an ${existingBot.status} bot configured for account ${account.mt5Account}`
            });
        }

        // Algorithm configurations
        const algorithmConfigs = {
            cognix: {
                name: 'Cognix Algorithm',
                minimumDeposit: 500
            },
            velnix: {
                name: 'Velnix Algorithm',
                minimumDeposit: 500
            },
            fironix: {
                name: 'Fironix Algorithm',
                minimumDeposit: 2000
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