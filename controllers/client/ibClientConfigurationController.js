// backend/controllers/ibClientConfigurationController.js
const IBClientConfiguration = require('../../models/client/IBClientConfiguration');
const IBCommission = require('../../models/IBCommission');
const IBWithdrawal = require('../../models/IBWithdrawal');
const IBConfiguration = require('../../models/admin/IBAdminConfiguration');
const User = require('../../models/User');
const Deposit = require('../../models/Deposit');
const Withdrawal = require('../../models/Withdrawal');
const crypto = require('crypto');
const Account = require('../../models/client/Account'); // Add this line with other imports
const { metaApi } = require('../../api/metaApi');


// @desc    Create a new IB referral code (or activate existing pending one)
// @route   POST /api/ibclients/ib-configurations/create
// @access  Private (Client)
exports.createIBConfiguration = async (req, res) => {
    try {
        // Check if user already has an IB configuration
        const existingConfig = await IBClientConfiguration.findOne({ userId: req.user.id });

        if (existingConfig) {
            // If user has a pending configuration without referral code, generate one
            if (existingConfig.status === 'pending' && !existingConfig.referralCode) {
                // Generate unique referral code
                let referralCode;
                let isUnique = false;
                let attempts = 0;
                const maxAttempts = 10;

                while (!isUnique && attempts < maxAttempts) {
                    referralCode = crypto.randomBytes(3).toString('hex').toUpperCase();
                    // console.log('Generated referral code:', referralCode);

                    const existingCode = await IBClientConfiguration.findOne({ referralCode });

                    if (!existingCode) {
                        isUnique = true;
                    }
                    attempts++;
                }

                if (!isUnique) {
                    return res.status(500).json({
                        success: false,
                        message: 'Failed to generate unique referral code'
                    });
                }

                // Update existing configuration with referral code and activate it
                existingConfig.referralCode = referralCode;
                existingConfig.status = 'active';
                await existingConfig.save();

                // console.log('Updated existing IB configuration with referral code:', referralCode);

                // Trigger notifications for IB activation
                if (req.notificationTriggers) {
                    await req.notificationTriggers.handleNewUserSignup(
                        req.user,
                        existingConfig.toObject()
                    );
                }

                return res.status(200).json({
                    success: true,
                    message: 'IB configuration activated successfully with referral code',
                    ibConfiguration: existingConfig
                });
            }
            // If user has pending configuration with referral code, just activate it
            else if (existingConfig.status === 'pending' && existingConfig.referralCode) {
                existingConfig.status = 'active';
                await existingConfig.save();

                return res.status(200).json({
                    success: true,
                    message: 'IB configuration activated successfully',
                    ibConfiguration: existingConfig
                });
            }
            // If user already has active configuration
            else {
                return res.status(400).json({
                    success: false,
                    message: 'You already have an active IB referral code'
                });
            }
        }

        // Generate new referral code for users without existing configuration
        let referralCode;
        let isUnique = false;
        let attempts = 0;
        const maxAttempts = 10;

        while (!isUnique && attempts < maxAttempts) {
            // Generate 6-character hex code
            referralCode = crypto.randomBytes(3).toString('hex').toUpperCase();
            console.log('Generated referral code:', referralCode);

            const existingCode = await IBClientConfiguration.findOne({ referralCode });

            if (!existingCode) {
                isUnique = true;
            }
            attempts++;
        }

        if (!isUnique) {
            return res.status(500).json({
                success: false,
                message: 'Failed to generate unique referral code'
            });
        }

        console.log('Final referral code before creation:', referralCode);

        const user = await User.findById(req.user.id);
        let parentIB = null;

        if (user.referredBy) {
            parentIB = await IBClientConfiguration.findOne({ referralCode: user.referredBy });
        }

        const ibConfiguration = await IBClientConfiguration.create({
            userId: req.user.id,
            referralCode,
            parent: parentIB ? parentIB._id : null,
            level: parentIB ? parentIB.level + 1 : 0,
            referredBy: user.referredBy,
            status: 'active'
        });

        console.log('Created new IB configuration with referral code:', referralCode);

        // Check if user was referred by someone and notify referrer
        if (parentIB) {
            const referrer = await User.findById(parentIB.userId).select('firstname lastname email');
            if (referrer && req.notificationTriggers) {
                await req.notificationTriggers.handleNewReferral(
                    ibConfiguration.toObject(),
                    referrer
                );
            }
        }

        // Trigger notifications for new IB signup
        if (req.notificationTriggers) {
            await req.notificationTriggers.handleNewUserSignup(
                req.user,
                ibConfiguration.toObject()
            );
        }

        res.status(201).json({
            success: true,
            message: 'IB configuration created successfully',
            ibConfiguration
        });
    } catch (error) {
        console.error('Create IB Configuration error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while creating your IB configuration.'
        });
    }
};


// @desc    Get user's own IB referral code with parent details
// @route   GET /api/ibclients/ib-configurations/my-code
// @access  Private (Client)
exports.getMyIBConfiguration = async (req, res) => {
    try {
        const ibConfiguration = await IBClientConfiguration.findOne({ userId: req.user.id })
            .populate({
                path: 'parent',
                populate: {
                    path: 'userId',
                    select: 'firstname lastname email'
                }
            });

        if (!ibConfiguration) {
            return res.status(204).json({
                success: false,
                message: 'No IB configuration found for this user'
            });
        }

        // Get parent referral details if exists
        let parentDetails = null;
        if (ibConfiguration.parent && ibConfiguration.parent.userId) {
            parentDetails = {
                name: `${ibConfiguration.parent.userId.firstname} ${ibConfiguration.parent.userId.lastname}`,
                email: ibConfiguration.parent.userId.email,
                referralCode: ibConfiguration.parent.referralCode,
                level: ibConfiguration.parent.level
            };
        }

        res.status(200).json({
            success: true,
            ibConfiguration: {
                ...ibConfiguration.toObject(),
                parentDetails
            }
        });
    } catch (error) {
        console.error('Get IB Configuration error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while fetching your IB configuration.'
        });
    }
};

// @desc    Get IB dashboard summary
// @route   GET /api/ibclients/ib-configurations/dashboard
// @access  Private (Client)
exports.getIBDashboardSummary = async (req, res) => {
    try {
        const ibConfiguration = await IBClientConfiguration.findOne({ userId: req.user.id });

        if (!ibConfiguration) {
            return res.status(204).json({
                success: false,
                message: 'No IB configuration found. Please create your referral code first.'
            });
        }

        // Get commission configurations from admin settings
        const adminConfigs = await IBConfiguration.find().populate('groupId');

        // Calculate total commissions earned (using bonusPerLot from admin configurations)
        const totalCommissions = await IBCommission.aggregate([
            { $match: { ibConfigurationId: ibConfiguration._id } },
            { $group: { _id: null, total: { $sum: "$commissionAmount" } } }
        ]);

        const totalCommission = totalCommissions.length > 0 ? totalCommissions[0].total : 0;

        // Get total withdrawals
        const totalWithdrawals = await IBWithdrawal.aggregate([
            {
                $match: {
                    ibConfigurationId: ibConfiguration._id,
                    status: { $in: ['completed', 'approved'] }
                }
            },
            { $group: { _id: null, total: { $sum: "$amount" } } }
        ]);

        const totalWithdrawn = totalWithdrawals.length > 0 ? totalWithdrawals[0].total : 0;

        const withdrawableBalance = totalCommission - totalWithdrawn;

        // Get partners count using the corrected method
        const partners = await this.getAllDownlinePartners(ibConfiguration._id);
        const partnersCount = partners.length;

        // ✅ ADD THIS BLOCK - Get total balance and equity from all partners
        const partnerUserIds = partners.map(p => p.userId._id);

        const accountStats = await Account.aggregate([
            { $match: { user: { $in: partnerUserIds } } },
            {
                $group: {
                    _id: null,
                    totalBalance: { $sum: "$balance" },
                    totalEquity: { $sum: "$equity" }
                }
            }
        ]);

        const totalBalance = accountStats.length > 0 ? accountStats[0].totalBalance : 0;
        const totalEquity = accountStats.length > 0 ? accountStats[0].totalEquity : 0;

        res.status(200).json({
            success: true,
            summary: {
                totalCommission,
                withdrawableBalance,
                totalWithdrawals: totalWithdrawn,
                partnersCount,
                totalBalance,      // ✅ ADD THIS
                totalEquity        // ✅ ADD THIS
            }
        });
    } catch (error) {
        console.error('Get IB Dashboard Summary error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while fetching your IB dashboard summary.'
        });
    }
};

// @desc    Get IB dashboard summary by tier/level
// @route   GET /api/ibclients/ib-configurations/dashboard/tier/:tier
// @access  Private (Client)
exports.getIBDashboardByTier = async (req, res) => {
    try {
        const { tier } = req.params;
        const tierLevel = parseInt(tier);

        const ibConfiguration = await IBClientConfiguration.findOne({ userId: req.user.id });

        if (!ibConfiguration) {
            return res.status(404).json({
                success: false,
                message: 'No IB configuration found. Please create your referral code first.'
            });
        }

        // Get all partners at the specified tier level
        const allPartners = await this.getAllDownlinePartners(ibConfiguration._id, ibConfiguration.level);
        const tierPartners = allPartners.filter(partner => partner.level === tierLevel);

        // ✅ Get Tier 1 partners specifically for tierSum calculation
        const tier1Partners = allPartners.filter(partner => partner.level === 1);
        const tier1UserIds = tier1Partners.map(p => p.userId._id);

        // ✅ Calculate tierSum from Tier 1 partners only
        let tierSum = 0;
        if (tier1UserIds.length > 0) {
            const tier1AccountStats = await Account.aggregate([
                { $match: { user: { $in: tier1UserIds } } },
                {
                    $group: {
                        _id: null,
                        totalBalance: { $sum: "$balance" }
                    }
                }
            ]);
            tierSum = tier1AccountStats.length > 0 ? tier1AccountStats[0].totalBalance : 0;
        }

        if (tierPartners.length === 0) {
            // ✅ GET TIER CONFIGURATIONS EVEN WHEN NO PARTNERS
            const tierConfigs = await IBConfiguration.find({ level: tierLevel })
                .populate('groupId');

            // Group thresholds by value
            const thresholdMap = {};
            tierConfigs.forEach(config => {
                const threshold = config.thresholdBalance;
                const groupName = config.groupId ? config.groupId.name : 'Unknown';

                if (!thresholdMap[threshold]) {
                    thresholdMap[threshold] = [];
                }
                thresholdMap[threshold].push(groupName);
            });

            // Convert to array format
            const thresholds = Object.entries(thresholdMap).map(([threshold, groups]) => ({
                threshold: parseFloat(threshold),
                accountTypes: groups,
                isEligible: tierSum >= parseFloat(threshold)
            }));

            // Calculate eligibility by account type
            const eligibilityByAccountType = {};
            tierConfigs.forEach(config => {
                const groupName = config.groupId ? config.groupId.name : 'Unknown';
                eligibilityByAccountType[groupName] = {
                    threshold: config.thresholdBalance,
                    isEligible: tierSum >= config.thresholdBalance
                };
            });

            return res.status(200).json({
                success: true,
                summary: {
                    totalMT5Balance: 0,
                    totalDeposit: 0,
                    totalWithdraw: 0,
                    totalVolumeTraded: 0,
                    totalRebates: 0,
                    totalClients: 0,
                    tierSum,
                    thresholds,
                    eligibilityByAccountType
                },
                clients: []
            });
        }

        // Get partner IDs for aggregation (for current tier)
        const partnerUserIds = tierPartners.map(p => p.userId._id);

        // Get total MT5 balance and equity (for current tier)
        const accountStats = await Account.aggregate([
            { $match: { user: { $in: partnerUserIds } } },
            {
                $group: {
                    _id: null,
                    totalBalance: { $sum: "$balance" },
                    totalEquity: { $sum: "$equity" }
                }
            }
        ]);

        const totalMT5Balance = accountStats.length > 0 ? accountStats[0].totalBalance : 0;

        // Get total deposits
        const depositStats = await Deposit.aggregate([
            {
                $match: {
                    user: { $in: partnerUserIds },
                    status: 'Approved'
                }
            },
            { $group: { _id: null, total: { $sum: "$amount" } } }
        ]);
        const totalDeposits = depositStats.length > 0 ? depositStats[0].total : 0;

        // Get total withdrawals
        const withdrawalStats = await Withdrawal.aggregate([
            {
                $match: {
                    user: { $in: partnerUserIds },
                    status: 'Approved'
                }
            },
            { $group: { _id: null, total: { $sum: "$amount" } } }
        ]);
        const totalWithdrawals = withdrawalStats.length > 0 ? withdrawalStats[0].total : 0;

        // Get total volume traded from commissions
        const volumeStats = await IBCommission.aggregate([
            {
                $match: {
                    ibConfigurationId: ibConfiguration._id,  // Filter by current IB
                    clientId: { $in: partnerUserIds }
                }
            },
            { $group: { _id: null, total: { $sum: "$volume" } } }
        ]);

        const totalVolumeTraded = volumeStats.length > 0 ? volumeStats[0].total : 0;

        // Get total rebates earned from this tier
        const rebateStats = await IBCommission.aggregate([
            {
                $match: {
                    ibConfigurationId: ibConfiguration._id,
                    clientId: { $in: partnerUserIds }
                }
            },
            { $group: { _id: null, total: { $sum: "$commissionAmount" } } }
        ]);

        const totalRebates = rebateStats.length > 0 ? rebateStats[0].total : 0;

        // Get tier configurations for all groups
        const tierConfigs = await IBConfiguration.find({ level: tierLevel })
            .populate('groupId');

        // Group thresholds by value
        const thresholdMap = {};
        tierConfigs.forEach(config => {
            const threshold = config.thresholdBalance;
            const groupName = config.groupId ? config.groupId.name : 'Unknown';

            if (!thresholdMap[threshold]) {
                thresholdMap[threshold] = [];
            }
            thresholdMap[threshold].push(groupName);
        });

        // ✅ FIXED: Convert to array format - isEligible based on tierSum
        const thresholds = Object.entries(thresholdMap).map(([threshold, groups]) => ({
            threshold: parseFloat(threshold),
            accountTypes: groups,
            isEligible: tierSum >= parseFloat(threshold) // ✅ Changed from totalMT5Balance to tierSum
        }));

        // ✅ FIXED: Calculate eligibility by account type - based on tierSum
        const eligibilityByAccountType = {};
        tierConfigs.forEach(config => {
            const groupName = config.groupId ? config.groupId.name : 'Unknown';
            eligibilityByAccountType[groupName] = {
                threshold: config.thresholdBalance,
                isEligible: tierSum >= config.thresholdBalance // ✅ Changed from totalMT5Balance to tierSum
            };
        });

        // Get detailed client list with ALL MT5 accounts
        const clientDetails = await Promise.all(tierPartners.map(async (partner) => {
            // Get ALL accounts for this partner
            const allAccounts = await Account.find({ user: partner.userId._id });

            // Calculate totals across all accounts
            const totalBalance = allAccounts.reduce((sum, acc) => sum + acc.balance, 0);
            const totalEquity = allAccounts.reduce((sum, acc) => sum + acc.equity, 0);

            // ✅ CORRECT - Gets volume only from current IB for this client
            const volumeData = await IBCommission.aggregate([
                {
                    $match: {
                        ibConfigurationId: ibConfiguration._id,  // Filter by current IB
                        clientId: partner.userId._id
                    }
                },
                { $group: { _id: null, volume: { $sum: "$volume" } } }
            ]);

            // Get rebate data
            const rebateData = await IBCommission.aggregate([
                {
                    $match: {
                        ibConfigurationId: ibConfiguration._id,
                        clientId: partner.userId._id
                    }
                },
                { $group: { _id: null, rebate: { $sum: "$commissionAmount" } } }
            ]);

            // Get deposits for this user
            const userDeposits = await Deposit.aggregate([
                {
                    $match: {
                        user: partner.userId._id,
                        status: 'Approved'
                    }
                },
                { $group: { _id: null, total: { $sum: "$amount" } } }
            ]);

            // Get withdrawals for this user
            const userWithdrawals = await Withdrawal.aggregate([
                {
                    $match: {
                        user: partner.userId._id,
                        status: 'Approved'
                    }
                },
                { $group: { _id: null, total: { $sum: "$amount" } } }
            ]);

            // Format accounts with detailed info
            const accounts = allAccounts.map(acc => ({
                mt5Account: acc.mt5Account,
                accountType: acc.accountType,
                balance: acc.balance,
                equity: acc.equity,
                status: acc.status ? 'Active' : 'Inactive'
            }));

            return {
                name: `${partner.userId.firstname} ${partner.userId.lastname}`,
                email: partner.userId.email,
                totalBalance,
                totalEquity,
                deposit: userDeposits.length > 0 ? userDeposits[0].total : 0,
                withdraw: userWithdrawals.length > 0 ? userWithdrawals[0].total : 0,
                volumeTraded: volumeData.length > 0 ? volumeData[0].volume : 0,
                rebate: rebateData.length > 0 ? rebateData[0].rebate : 0,
                regDate: partner.createdAt,
                accounts: accounts,
                accountCount: accounts.length
            };
        }));

        res.status(200).json({
            success: true,
            summary: {
                totalMT5Balance,
                totalDeposit: totalDeposits,
                totalWithdraw: totalWithdrawals,
                totalVolumeTraded,
                totalRebates,
                totalClients: tierPartners.length,
                tierSum, // ✅ Always shows Tier 1 total MT5 balance
                thresholds,
                eligibilityByAccountType
            },
            clients: clientDetails
        });
    } catch (error) {
        console.error('Get IB Dashboard By Tier error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while fetching tier dashboard.'
        });
    }
};

// @desc    Get available tier levels
// @route   GET /api/ibclients/ib-configurations/available-tiers
// @access  Private (Client)
exports.getAvailableTiers = async (req, res) => {
    try {
        const ibConfiguration = await IBClientConfiguration.findOne({ userId: req.user.id });

        if (!ibConfiguration) {
            return res.status(404).json({
                success: false,
                message: 'No IB configuration found.'
            });
        }

        // Get all partners to determine which tiers have data
        const allPartners = await this.getAllDownlinePartners(ibConfiguration._id, ibConfiguration.level);

        // console.log('All downline partners:', allPartners);
        // Get unique levels from partners
        const availableLevels = [...new Set(allPartners.map(p => p.level))].sort((a, b) => a - b);
        // console.log('Available levels from partners:', availableLevels);

        // ✅ START: ADD THIS BLOCK HERE
        // Get Tier 1 partners for eligibility calculation
        const tier1Partners = allPartners.filter(partner => partner.level === 1);
        const tier1UserIds = tier1Partners.map(p => p.userId._id);
        // Calculate tierSum from Tier 1 partners only
        let tierSum = 0;
        if (tier1UserIds.length > 0) {
            const tier1AccountStats = await Account.aggregate([
                { $match: { user: { $in: tier1UserIds } } },
                {
                    $group: {
                        _id: null,
                        totalBalance: { $sum: "$balance" }
                    }
                }
            ]);
            tierSum = tier1AccountStats.length > 0 ? tier1AccountStats[0].totalBalance : 0;
        }

        // Get max level from admin configuration
        // const maxConfig = await IBConfiguration.findOne().sort({ level: -1 });
        // const maxTier = maxConfig ? maxConfig.level - 1 : 10;

        // Fixed to always show exactly 10 tiers
        const maxTier = 10;

        // Create tier array from 1 to maxTier
        const allTiers = Array.from({ length: maxTier }, (_, i) => i + 1);

        // Get tier configurations
        const tierConfigs = await IBConfiguration.find().populate('groupId').sort({ level: 1 });

        const tiersWithData = allTiers.map(tier => {
            const config = tierConfigs.find(c => c.level === tier);
            const hasPartnersInTier = availableLevels.includes(tier);

            // Check eligibility: partners must exist AND tierSum must meet threshold
            const isEligible = config ? tierSum >= config.thresholdBalance : false;

            return {
                tier,
                hasData: hasPartnersInTier,
                //  && isEligible, // Only true when both conditions are met
                config: config || null
            };
        });

        res.status(200).json({
            success: true,
            tiers: tiersWithData,
            availableLevels
        });
    } catch (error) {
        console.error('Get Available Tiers error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while fetching available tiers.'
        });
    }
};


// Helper function to get all downline partners recursively with level normalization
exports.getAllDownlinePartners = async (ibConfigId, currentUserLevel = null) => {
    try {
        // Find all partners that have this IB as parent (direct referrals)
        const directPartners = await IBClientConfiguration.find({
            parent: ibConfigId
        }).populate('userId', 'firstname lastname email');

        let allPartners = [];

        // Process direct partners
        for (const partner of directPartners) {
            // If currentUserLevel is provided, normalize the level for display
            let displayLevel = partner.level;
            if (currentUserLevel !== null) {
                displayLevel = partner.level - currentUserLevel;
            }

            // Add partner with normalized level
            allPartners.push({
                ...partner.toObject(),
                level: displayLevel // Override level with normalized value
            });

            // Recursively get partners of each direct partner
            const subPartners = await this.getAllDownlinePartners(partner._id, currentUserLevel);
            allPartners = allPartners.concat(subPartners);
        }

        return allPartners;
    } catch (error) {
        console.error('Error getting downline partners:', error);
        return [];
    }
};

// @desc    Get all partners/downline list
// @route   GET /api/ibclients/ib-configurations/partners
// @access  Private (Client)
exports.getPartnersList = async (req, res) => {
    try {
        // console.log('Getting partners list for user:', req.user.id);
        const ibConfiguration = await IBClientConfiguration.findOne({ userId: req.user.id });

        // console.log('IB Configuration:', ibConfiguration);
        if (!ibConfiguration) {
            return res.status(204).json({
                success: false,
                message: 'No IB configuration found. Please create your referral code first.'
            });
        }

        // console.log('IB Configuration found:', ibConfiguration._id);

        // Get all partners with levels normalized based on current user's level
        const partners = await this.getAllDownlinePartners(ibConfiguration._id, ibConfiguration.level);

        // console.log('Total partners found:', partners.length);
        // console.log('Sample partners data:', partners);

        if (partners.length === 0) {
            return res.status(200).json({
                success: true,
                partners: []
            });
        }

        const enhancedPartners = await Promise.all(partners.map(async (partner) => {
            try {
                // Get total volume from this partner's transactions
                const commissions = await IBCommission.aggregate([
                    {
                        $match: {
                            ibConfigurationId: ibConfiguration._id,  // Add this line
                            clientId: partner.userId._id
                        }
                    },
                    { $group: { _id: null, total: { $sum: "$volume" } } }
                ]);

                const totalVolume = commissions.length > 0 ? commissions[0].total : 0;

                // Get commissions earned from this partner
                const earned = await IBCommission.aggregate([
                    {
                        $match: {
                            ibConfigurationId: ibConfiguration._id,
                            clientId: partner.userId._id
                        }
                    },
                    { $group: { _id: null, total: { $sum: "$commissionAmount" } } }
                ]);

                const totalEarned = earned.length > 0 ? earned[0].total : 0;


                // Get account data for this partner
                const accountData = await Account.aggregate([
                    { $match: { user: partner.userId._id } },
                    {
                        $group: {
                            _id: null,
                            totalBalance: { $sum: "$balance" },
                            totalEquity: { $sum: "$equity" }
                        }
                    }
                ]);

                const totalBalance = accountData.length > 0 ? accountData[0].totalBalance : 0;
                const totalEquity = accountData.length > 0 ? accountData[0].totalEquity : 0;

                return {
                    _id: partner._id,
                    userId: partner.userId,
                    referralCode: partner.referralCode,
                    level: partner.level, // This is now the normalized level
                    totalVolume,
                    totalEarned,
                    totalBalance,
                    totalEquity,
                    createdAt: partner.createdAt
                };
            } catch (error) {
                console.error('Error processing partner:', partner._id, error);
                return {
                    _id: partner._id,
                    userId: partner.userId,
                    referralCode: partner.referralCode,
                    level: partner.level,
                    totalVolume: 0,
                    totalEarned: 0,
                    totalBalance: 0,
                    totalEquity: 0,
                    createdAt: partner.createdAt
                };
            }
        }));

        console.log('Enhanced partners:', enhancedPartners.length);

        res.status(200).json({
            success: true,
            partners: enhancedPartners
        });
    } catch (error) {
        console.error('Get Partners List error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while fetching your partners list.'
        });
    }
};

// Get all accounts for a specific user
exports.getPartnersAccounts = async (req, res) => {
    try {
        console.log('Getting partners list for user:', req.user.id);
        const ibConfiguration = await IBClientConfiguration.findOne({ userId: req.user.id });
        console.log('IB Configuration:', ibConfiguration);

        if (!ibConfiguration) {
            return res.status(204).json({
                success: false,
                message: 'No IB configuration found. Please create your referral code first.'
            });
        }

        console.log('IB Configuration found:', ibConfiguration._id);

        // Get all partners with levels normalized based on current user's level
        const partners = await this.getAllDownlinePartners(ibConfiguration._id, ibConfiguration.level);
        console.log('Total partners found:', partners.length);

        if (partners.length === 0) {
            return res.status(200).json({
                success: true,
                count: 0,
                data: []
            });
        }

        // Get all partner user IDs
        const partnerUserIds = partners.map(partner => partner.userId._id);

        // Get all accounts for all partners at once
        const allAccounts = await Account.find({
            user: { $in: partnerUserIds }
        }).select('mt5Account name accountType leverage balance equity managerIndex user')
            .sort({ createdAt: -1 });

        console.log('Total accounts found for all partners:', allAccounts.length);

        if (allAccounts.length === 0) {
            return res.status(200).json({
                success: true,
                count: 0,
                data: []
            });
        }

        try {
            // Extract MT5 accounts and group by manager index
            const accountsByManager = {};
            allAccounts.forEach(account => {
                const managerIndex = account.managerIndex || '3';
                if (!accountsByManager[managerIndex]) {
                    accountsByManager[managerIndex] = [];
                }
                accountsByManager[managerIndex].push({
                    mt5Account: parseInt(account.mt5Account),
                    accountId: account._id
                });
            });

            console.log('Accounts grouped by manager:', accountsByManager);

            // Fetch updated info for each manager group
            for (const [managerIndex, managerAccounts] of Object.entries(accountsByManager)) {
                const mt5AccountNumbers = managerAccounts.map(acc => acc.mt5Account);
                console.log(`Fetching info for Manager ${managerIndex}:`, mt5AccountNumbers);

                const requestData = {
                    Manager_Index: parseInt(managerIndex),
                    MT5Accounts: mt5AccountNumbers
                };

                try {
                    const response = await metaApi.post(`/GetUserInfoByAccounts`, requestData);

                    console.log(`API Response for Manager ${managerIndex}:`, response.data);

                    // Update accounts in database if API call was successful
                    if (response.data && Array.isArray(response.data)) {
                        const updatePromises = response.data.map(async (userInfo) => {
                            const mt5Account = userInfo.MT5Account || userInfo.Login || userInfo.login;
                            const balance = userInfo.Balance || userInfo.balance || 0;
                            const equity = userInfo.Equity || userInfo.equity || 0;

                            console.log(`Processing account data:`, {
                                mt5Account,
                                balance,
                                equity,
                                rawData: userInfo
                            });

                            if (mt5Account) {
                                // Find the corresponding account ID
                                const accountMapping = managerAccounts.find(acc => acc.mt5Account === mt5Account);
                                if (accountMapping) {
                                    console.log(`Updating account ${mt5Account}: Balance=${balance}, Equity=${equity}`);
                                    const updatedAccount = await Account.findByIdAndUpdate(
                                        accountMapping.accountId,
                                        {
                                            balance: balance,
                                            equity: equity
                                        },
                                        { new: true }
                                    );
                                    console.log(`Account updated successfully:`, updatedAccount);
                                    return updatedAccount;
                                } else {
                                    console.log(`No account mapping found for MT5Account: ${mt5Account}`);
                                }
                            } else {
                                console.log(`No MT5Account found in API response:`, userInfo);
                            }
                            return null;
                        });

                        await Promise.all(updatePromises.filter(p => p !== null));
                    }
                } catch (apiError) {
                    console.error(`API Error for Manager ${managerIndex}:`, apiError.message);
                    // Continue with other managers even if one fails
                }
            }

            // Fetch updated accounts from database for all partners
            const updatedAccounts = await Account.find({
                user: { $in: partnerUserIds }
            }).select('mt5Account name accountType leverage balance equity')
                .sort({ createdAt: -1 });

            console.log('Updated accounts sent to frontend:', updatedAccounts.length);

            return res.status(200).json({
                success: true,
                count: updatedAccounts.length,
                data: updatedAccounts
            });

        } catch (apiError) {
            console.error('External API Error in getPartnersAccounts:', apiError.message);

            // If API fails, still return the accounts from database
            console.log('API failed, returning accounts from database');
            return res.status(200).json({
                success: true,
                count: allAccounts.length,
                data: allAccounts.map(account => ({
                    _id: account._id,
                    mt5Account: account.mt5Account,
                    name: account.name,
                    accountType: account.accountType,
                    leverage: account.leverage,
                    balance: account.balance,
                    equity: account.equity
                })),
                warning: 'Account balances may not be up to date due to API error'
            });
        }

    } catch (error) {
        console.error('Error fetching partners accounts:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to fetch partners accounts: ' + error.message
        });
    }
};

// Get all accounts for a specific user
exports.getPartnersAccounts = async (req, res) => {
    try {
        console.log('Getting partners list for user:', req.user.id);
        const ibConfiguration = await IBClientConfiguration.findOne({ userId: req.user.id });
        console.log('IB Configuration:', ibConfiguration);

        if (!ibConfiguration) {
            return res.status(204).json({
                success: false,
                message: 'No IB configuration found. Please create your referral code first.'
            });
        }

        console.log('IB Configuration found:', ibConfiguration._id);

        // Get all partners with levels normalized based on current user's level
        const partners = await this.getAllDownlinePartners(ibConfiguration._id, ibConfiguration.level);
        console.log('Total partners found:', partners.length);

        if (partners.length === 0) {
            return res.status(200).json({
                success: true,
                count: 0,
                data: []
            });
        }

        // Get all partner user IDs
        const partnerUserIds = partners.map(partner => partner.userId._id);

        // Get all accounts for all partners at once
        const allAccounts = await Account.find({
            user: { $in: partnerUserIds }
        }).select('mt5Account name accountType leverage balance equity managerIndex user')
            .sort({ createdAt: -1 });

        console.log('Total accounts found for all partners:', allAccounts.length);

        if (allAccounts.length === 0) {
            return res.status(200).json({
                success: true,
                count: 0,
                data: []
            });
        }

        try {
            // Extract MT5 accounts and group by manager index
            const accountsByManager = {};
            allAccounts.forEach(account => {
                const managerIndex = account.managerIndex || '3';
                if (!accountsByManager[managerIndex]) {
                    accountsByManager[managerIndex] = [];
                }
                accountsByManager[managerIndex].push({
                    mt5Account: parseInt(account.mt5Account),
                    accountId: account._id
                });
            });

            console.log('Accounts grouped by manager:', accountsByManager);

            // Fetch updated info for each manager group
            for (const [managerIndex, managerAccounts] of Object.entries(accountsByManager)) {
                const mt5AccountNumbers = managerAccounts.map(acc => acc.mt5Account);
                console.log(`Fetching info for Manager ${managerIndex}:`, mt5AccountNumbers);

                const apiUrl = `${process.env.MT5_API_URL}/GetUserInfoByAccounts`;
                const requestData = {
                    Manager_Index: parseInt(managerIndex),
                    MT5Accounts: mt5AccountNumbers
                };

                const axios = require('axios');

                try {
                    const response = await axios.post(apiUrl, requestData, {
                        headers: {
                            'Content-Type': 'application/json'
                        }
                    });

                    // console.log(`API Response for Manager ${managerIndex}:`, response.data);

                    // Update accounts in database if API call was successful
                    if (response.data && Array.isArray(response.data)) {
                        const updatePromises = response.data.map(async (userInfo) => {
                            const mt5Account = userInfo.MT5Account || userInfo.Login || userInfo.login;
                            const balance = userInfo.Balance || userInfo.balance || 0;
                            const equity = userInfo.Equity || userInfo.equity || 0;

                            // console.log(`Processing account data:`, {
                            //     mt5Account,
                            //     balance,
                            //     equity,
                            //     rawData: userInfo
                            // });

                            if (mt5Account) {
                                // Find the corresponding account ID
                                const accountMapping = managerAccounts.find(acc => acc.mt5Account === mt5Account);
                                if (accountMapping) {
                                    console.log(`Updating account ${mt5Account}: Balance=${balance}, Equity=${equity}`);
                                    const updatedAccount = await Account.findByIdAndUpdate(
                                        accountMapping.accountId,
                                        {
                                            balance: balance,
                                            equity: equity
                                        },
                                        { new: true }
                                    );
                                    // console.log(`Account updated successfully:`, updatedAccount);
                                    return updatedAccount;
                                } else {
                                    console.log(`No account mapping found for MT5Account: ${mt5Account}`);
                                }
                            } else {
                                console.log(`No MT5Account found in API response:`, userInfo);
                            }
                            return null;
                        });

                        await Promise.all(updatePromises.filter(p => p !== null));
                    }
                } catch (apiError) {
                    console.error(`API Error for Manager ${managerIndex}:`, apiError.message);
                    // Continue with other managers even if one fails
                }
            }

            // Fetch updated accounts from database for all partners
            const updatedAccounts = await Account.find({
                user: { $in: partnerUserIds }
            }).select('user mt5Account name accountType leverage balance equity')
                .sort({ createdAt: -1 });

            console.log('Updated accounts sent to frontend:', updatedAccounts.length);

            return res.status(200).json({
                success: true,
                count: updatedAccounts.length,
                data: updatedAccounts
            });

        } catch (apiError) {
            console.error('External API Error in getPartnersAccounts:', apiError.message);

            // If API fails, still return the accounts from database
            console.log('API failed, returning accounts from database');
            return res.status(200).json({
                success: true,
                count: allAccounts.length,
                data: allAccounts.map(account => ({
                    _id: account._id,
                    user: account.user,
                    mt5Account: account.mt5Account,
                    name: account.name,
                    accountType: account.accountType,
                    leverage: account.leverage,
                    balance: account.balance,
                    equity: account.equity
                })),
                warning: 'Account balances may not be up to date due to API error'
            });
        }

    } catch (error) {
        console.error('Error fetching partners accounts:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to fetch partners accounts: ' + error.message
        });
    }
};



// @desc    Verify and apply referral code during signup
// @route   POST /api/ibclients/ib-configurations/verify-referral
// @access  Public
exports.verifyReferralCode = async (req, res) => {
    try {
        const { referralCode } = req.body;

        if (!referralCode) {
            return res.status(400).json({
                success: false,
                message: 'Referral code is required'
            });
        }

        const ibConfiguration = await IBClientConfiguration.findOne({
            referralCode,
            status: 'active'
        });

        if (!ibConfiguration) {
            return res.status(404).json({
                success: false,
                message: 'Invalid or inactive referral code'
            });
        }

        const referringUser = await User.findById(ibConfiguration.userId);

        if (!referringUser) {
            return res.status(404).json({
                success: false,
                message: 'Referring user not found'
            });
        }

        res.status(200).json({
            success: true,
            message: 'Valid referral code',
            referralInfo: {
                referralCode,
                referringUserName: `${referringUser.firstname} ${referringUser.lastname}`
            }
        });
    } catch (error) {
        console.error('Verify Referral Code error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while verifying the referral code.'
        });
    }
};

// Helper function to get all downline partners for tree building
exports.getAllDownlinePartnersForTree = async (ibConfigId) => {
    try {
        // Find all partners that have this IB as parent (direct referrals)
        const directPartners = await IBClientConfiguration.find({
            parent: ibConfigId
        }).populate('userId', 'firstname lastname email');

        let allPartners = [];

        // Process direct partners
        for (const partner of directPartners) {
            // Add partner as-is (we'll handle level assignment in tree building)
            allPartners.push(partner.toObject());

            // Recursively get partners of each direct partner
            const subPartners = await this.getAllDownlinePartnersForTree(partner._id);
            allPartners = allPartners.concat(subPartners);
        }

        return allPartners;
    } catch (error) {
        console.error('Error getting downline partners for tree:', error);
        return [];
    }
};

// @desc    Get IB tree data with proper hierarchy - ROOT > L0 > L1 > L2 format
// @route   GET /api/ibclients/ib-configurations/tree
// @access  Private (Client)
exports.getIBTree = async (req, res) => {
    try {
        const userIBConfig = await IBClientConfiguration.findOne({ userId: req.user.id })
            .populate('userId', 'firstname lastname email');

        if (!userIBConfig) {
            return res.status(404).json({
                success: false,
                message: 'No IB configuration found. Please create your referral code first.'
            });
        }

        let rootNode = null;
        let currentUserNode = null;

        // If user has a parent (was referred by someone)
        if (userIBConfig.parent) {
            // Find the parent who referred this user
            const parentConfig = await IBClientConfiguration.findById(userIBConfig.parent)
                .populate('userId', 'firstname lastname email');

            if (parentConfig) {
                // Parent becomes ROOT
                rootNode = {
                    id: parentConfig._id.toString(),
                    name: `${parentConfig.userId.firstname} ${parentConfig.userId.lastname}`,
                    email: parentConfig.userId.email,
                    referralCode: parentConfig.referralCode,
                    level: 'ROOT',
                    isRoot: true,
                    children: []
                };

                // Current user becomes L0 (first level under root)
                currentUserNode = {
                    id: userIBConfig._id.toString(),
                    name: `${req.user.firstname} ${req.user.lastname} (You)`,
                    email: req.user.email,
                    referralCode: userIBConfig.referralCode,
                    level: '0',
                    isCurrentUser: true,
                    children: []
                };

                // Add current user as child of root
                rootNode.children.push(currentUserNode);
            }
        } else {
            // User has no parent, so user becomes ROOT
            currentUserNode = {
                id: userIBConfig._id.toString(),
                name: `${req.user.firstname} ${req.user.lastname} (You)`,
                email: req.user.email,
                referralCode: userIBConfig.referralCode,
                level: 'ROOT',
                isCurrentUser: true,
                isRoot: true,
                children: []
            };
            rootNode = currentUserNode;
        }

        // Get all downline partners of the current user
        const userDownlinePartners = await this.getAllDownlinePartnersForTree(userIBConfig._id);

        // console.log('User downline partners:', userDownlinePartners.length);

        // Build tree structure for current user's downline with L1, L2, L3... format
        const buildDownlineTree = (partners, parentId, baseLevel) => {
            // Find direct children of the parent
            const directChildren = partners.filter(partner =>
                partner.parent && partner.parent.toString() === parentId
            );

            return directChildren.map((child, index) => {
                // Calculate level: L1, L2, L3, etc. for user's direct downline
                const levelNumber = baseLevel + 1;
                const levelLabel = `${levelNumber}`;

                const childNode = {
                    id: child._id.toString(),
                    name: `${child.userId.firstname} ${child.userId.lastname}`,
                    email: child.userId.email,
                    referralCode: child.referralCode,
                    level: levelLabel,
                    children: []
                };

                // Recursively build children
                childNode.children = buildDownlineTree(partners, child._id.toString(), levelNumber);

                return childNode;
            });
        };

        // Add downline partners to current user's children
        // Start with L1 for user's direct referrals (baseLevel = 0, so first level becomes L1)
        const startingLevel = userIBConfig.parent ? 0 : 0; // Always start from 0 for L1, L2, L3...
        currentUserNode.children = buildDownlineTree(
            userDownlinePartners,
            userIBConfig._id.toString(),
            startingLevel
        );

        res.status(200).json({
            success: true,
            treeData: rootNode,
            currentUserLevel: currentUserNode.level,
            hasParent: !!userIBConfig.parent,
            totalDownlinePartners: userDownlinePartners.length
        });
    } catch (error) {
        console.error('Get IB Tree error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while fetching your IB tree data.'
        });
    }
};

