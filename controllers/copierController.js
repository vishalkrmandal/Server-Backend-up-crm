// Backend/controllers/copierController.js
const Copier = require('../models/Copier');
const Master = require('../models/Master');
const Copy = require('../models/Copy');
const Account = require('../models/client/Account');
const CopyTrade = require('../models/CopyTrade');

// @desc    Get all copiers for a user
// @route   GET /api/copy/copiers
// @access  Private
exports.getCopiers = async (req, res) => {
    try {
        const copiers = await Copier.find({ user: req.user.id, isActive: true })
            .populate('userDetails', 'firstname lastname email')
            .populate('accountDetails', 'accountNumber balance')
            .populate({
                path: 'masters.masterId',
                populate: {
                    path: 'userDetails',
                    select: 'firstname lastname'
                }
            })
            .populate('masters.masterAccountId', 'accountNumber')
            .sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            count: copiers.length,
            data: copiers
        });
    } catch (error) {
        console.error('Get copiers error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error while fetching copiers'
        });
    }
};

// @desc    Get single copier
// @route   GET /api/copy/copiers/:id
// @access  Private
exports.getCopier = async (req, res) => {
    try {
        const copier = await Copier.findOne({
            _id: req.params.id,
            user: req.user.id
        })
            .populate('userDetails', 'firstname lastname email')
            .populate('accountDetails', 'accountNumber balance')
            .populate({
                path: 'masters.masterId',
                populate: {
                    path: 'userDetails',
                    select: 'firstname lastname'
                }
            })
            .populate('masters.masterAccountId', 'accountNumber');

        if (!copier) {
            return res.status(404).json({
                success: false,
                message: 'Copier not found'
            });
        }

        res.status(200).json({
            success: true,
            data: copier
        });
    } catch (error) {
        console.error('Get copier error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error while fetching copier'
        });
    }
};

// @desc    Start copying a master
// @route   POST /api/copy/copiers/start-copying
// @access  Private
exports.startCopying = async (req, res) => {
    try {
        const {
            masterId,
            accountId,
            investmentAmount,
            copyRatio = 1
        } = req.body;

        // Validate required fields
        if (!masterId || !accountId || !investmentAmount) {
            return res.status(400).json({
                success: false,
                message: 'Please provide master, account, and investment amount'
            });
        }

        // Validate investment amount
        if (investmentAmount <= 0) {
            return res.status(400).json({
                success: false,
                message: 'Investment amount must be greater than 0'
            });
        }

        // Check if account belongs to user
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

        // Check if account has sufficient balance
        if (account.balance < investmentAmount) {
            return res.status(400).json({
                success: false,
                message: 'Insufficient account balance'
            });
        }

        // Check if master exists and is active
        const master = await Master.findOne({
            _id: masterId,
            isActive: true
        });

        if (!master) {
            return res.status(404).json({
                success: false,
                message: 'Master not found or not active'
            });
        }

        // Check if user is trying to copy their own master
        if (master.user.toString() === req.user.id) {
            return res.status(400).json({
                success: false,
                message: 'You cannot copy your own master account'
            });
        }

        // Find or create Copy record for copier
        let copyRecord = await Copy.findOne({
            user: req.user.id,
            accounts: accountId,
            copyType: 'Copier'
        });

        if (!copyRecord) {
            copyRecord = await Copy.create({
                user: req.user.id,
                accounts: [accountId],
                copyType: 'Copier',
                status: 'accepted'
            });
        }

        // Find or create Copier record
        let copier = await Copier.findOne({
            user: req.user.id,
            account: accountId
        });

        if (!copier) {
            copier = await Copier.create({
                user: req.user.id,
                copyId: copyRecord._id,
                account: accountId
            });
        }

        // Check if already copying this master
        const existingMaster = copier.masters.find(
            m => m.masterId.toString() === masterId
        );

        if (existingMaster && existingMaster.status === 'active') {
            return res.status(400).json({
                success: false,
                message: 'Already copying this master'
            });
        }

        // Check free trial eligibility
        let freeTrialUsed = false;
        let freeTrialEndDate = null;

        if (master.freeTrialEnabled && !existingMaster) {
            freeTrialUsed = true;
            freeTrialEndDate = new Date();
            freeTrialEndDate.setDate(freeTrialEndDate.getDate() + 7); // 7 days free trial
        }

        // Add master to copier's masters list
        const masterData = {
            masterId: master._id,
            masterUserId: master.user,
            masterAccountId: master.account,
            investmentAmount,
            copyRatio,
            freeTrialUsed,
            freeTrialEndDate,
            status: 'active'
        };

        if (existingMaster) {
            // Update existing master entry
            const masterIndex = copier.masters.findIndex(
                m => m.masterId.toString() === masterId
            );
            copier.masters[masterIndex] = { ...copier.masters[masterIndex].toObject(), ...masterData };
        } else {
            // Add new master
            copier.masters.push(masterData);
        }

        // Update copier totals
        copier.totalInvestment += investmentAmount;
        await copier.save();

        // Add copier to master's copiers list
        const copierData = {
            copierId: copier._id,
            copierUserId: req.user.id,
            copierAccountId: accountId,
            investmentAmount,
            status: 'active'
        };

        const existingCopierIndex = master.copiers.findIndex(
            c => c.copierUserId.toString() === req.user.id &&
                c.copierAccountId.toString() === accountId
        );

        if (existingCopierIndex > -1) {
            master.copiers[existingCopierIndex] = { ...master.copiers[existingCopierIndex].toObject(), ...copierData };
        } else {
            master.copiers.push(copierData);
            master.totalCopiers += 1;
        }

        await master.save();

        // Deduct investment amount from account balance
        account.balance -= investmentAmount;
        await account.save();

        // Populate and return updated copier
        await copier.populate('userDetails', 'firstname lastname email');
        await copier.populate('accountDetails', 'accountNumber balance');
        await copier.populate({
            path: 'masters.masterId',
            populate: {
                path: 'userDetails',
                select: 'firstname lastname'
            }
        });

        res.status(200).json({
            success: true,
            message: 'Started copying master successfully',
            data: copier
        });

    } catch (error) {
        console.error('Start copying error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error while starting copy'
        });
    }
};

// @desc    Stop copying a master
// @route   POST /api/copy/copiers/stop-copying
// @access  Private
exports.stopCopying = async (req, res) => {
    try {
        const { masterId, accountId } = req.body;

        if (!masterId || !accountId) {
            return res.status(400).json({
                success: false,
                message: 'Please provide master and account IDs'
            });
        }

        const copier = await Copier.findOne({
            user: req.user.id,
            account: accountId
        });

        if (!copier) {
            return res.status(404).json({
                success: false,
                message: 'Copier not found'
            });
        }

        const masterIndex = copier.masters.findIndex(
            m => m.masterId.toString() === masterId && m.status === 'active'
        );

        if (masterIndex === -1) {
            return res.status(404).json({
                success: false,
                message: 'Not copying this master'
            });
        }

        const masterData = copier.masters[masterIndex];

        // Update copier master status
        copier.masters[masterIndex].status = 'stopped';
        copier.masters[masterIndex].endDate = new Date();

        // Return investment amount to account
        const account = await Account.findById(accountId);
        const returnAmount = masterData.investmentAmount + masterData.currentProfit;
        account.balance += returnAmount;
        await account.save();

        await copier.save();

        // Update master's copier list
        const master = await Master.findById(masterId);
        if (master) {
            const copierIndex = master.copiers.findIndex(
                c => c.copierUserId.toString() === req.user.id &&
                    c.copierAccountId.toString() === accountId
            );

            if (copierIndex > -1) {
                master.copiers[copierIndex].status = 'stopped';
                master.totalCopiers = Math.max(0, master.totalCopiers - 1);
                await master.save();
            }
        }

        res.status(200).json({
            success: true,
            message: 'Stopped copying master successfully',
            returnAmount
        });

    } catch (error) {
        console.error('Stop copying error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error while stopping copy'
        });
    }
};

// @desc    Get copier trades for a specific master
// @route   GET /api/copy/copiers/:copierId/masters/:masterId/trades
// @access  Private
exports.getCopierTrades = async (req, res) => {
    try {
        const { copierId, masterId } = req.params;

        // Verify copier belongs to user
        const copier = await Copier.findOne({
            _id: copierId,
            user: req.user.id
        });

        if (!copier) {
            return res.status(404).json({
                success: false,
                message: 'Copier not found'
            });
        }

        // Get trades for this copier-master pair
        const trades = await CopyTrade.find({
            copierId,
            masterId
        })
            .populate('masterId', 'nickname')
            .sort({ openTime: -1 });

        res.status(200).json({
            success: true,
            count: trades.length,
            data: trades
        });

    } catch (error) {
        console.error('Get copier trades error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error while fetching trades'
        });
    }
};

// @desc    Get copier statistics
// @route   GET /api/copy/copiers/:id/stats
// @access  Private
exports.getCopierStats = async (req, res) => {
    try {
        const copier = await Copier.findOne({
            _id: req.params.id,
            user: req.user.id
        });

        if (!copier) {
            return res.status(404).json({
                success: false,
                message: 'Copier not found'
            });
        }

        // Calculate statistics
        const stats = {
            totalMasters: copier.masters.filter(m => m.status === 'active').length,
            totalInvestment: copier.totalInvestment,
            totalProfit: copier.totalProfit,
            totalCommissionPaid: copier.totalCommissionPaid,
            profitLossRatio: copier.totalInvestment > 0 ?
                ((copier.totalProfit / copier.totalInvestment) * 100).toFixed(2) : 0
        };

        res.status(200).json({
            success: true,
            data: stats
        });

    } catch (error) {
        console.error('Get copier stats error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error while fetching stats'
        });
    }
};