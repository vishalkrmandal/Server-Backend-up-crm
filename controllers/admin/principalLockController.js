const Account = require('../../models/client/Account');
const Deposit = require('../../models/Deposit');
const User = require('../../models/User');

// @desc    Get all accounts with principal lock status
// @route   GET /api/admin/principal-lock
// @access  Private (admin, superadmin)
exports.getAllAccountsWithLockStatus = async (req, res) => {
    try {
        const accounts = await Account.find()
            .populate('user', 'firstname lastname email')
            .sort({ createdAt: -1 });

        // Get total deposits for each account
        const accountsWithDeposits = await Promise.all(
            accounts.map(async (account) => {
                const deposits = await Deposit.aggregate([
                    {
                        $match: {
                            account: account._id,
                            status: 'Approved'
                        }
                    },
                    {
                        $group: {
                            _id: null,
                            totalDeposits: { $sum: '$amount' }
                        }
                    }
                ]);

                const totalDeposits = deposits.length > 0 ? deposits[0].totalDeposits : 0;
                const withdrawableBalance = Math.max(0, account.balance - totalDeposits);

                return {
                    _id: account._id,
                    mt5Account: account.mt5Account,
                    accountType: account.accountType,
                    balance: account.balance,
                    totalDeposits,
                    withdrawableBalance,
                    principalLocked: account.principalLocked,
                    user: account.user
                };
            })
        );

        res.status(200).json({
            success: true,
            count: accountsWithDeposits.length,
            data: accountsWithDeposits
        });
    } catch (error) {
        console.error('Get accounts with lock status error:', error);
        res.status(500).json({
            success: false,
            message: 'Error fetching accounts'
        });
    }
};

// @desc    Toggle principal lock for an account
// @route   PUT /api/admin/principal-lock/:accountId
// @access  Private (admin, superadmin)
exports.togglePrincipalLock = async (req, res) => {
    try {
        const { principalLocked } = req.body;

        const account = await Account.findByIdAndUpdate(
            req.params.accountId,
            { principalLocked },
            { new: true }
        ).populate('user', 'firstname lastname email');

        if (!account) {
            return res.status(404).json({
                success: false,
                message: 'Account not found'
            });
        }

        res.status(200).json({
            success: true,
            message: `Principal ${principalLocked ? 'locked' : 'unlocked'} successfully`,
            data: account
        });
    } catch (error) {
        console.error('Toggle principal lock error:', error);
        res.status(500).json({
            success: false,
            message: 'Error toggling principal lock'
        });
    }
};

// @desc    Toggle principal lock for all accounts
// @route   PUT /api/admin/principal-lock/toggle-all
// @access  Private (admin, superadmin)
exports.toggleAllPrincipalLock = async (req, res) => {
    try {
        const { principalLocked } = req.body;

        // Update all accounts
        const result = await Account.updateMany(
            {},
            { principalLocked }
        );

        res.status(200).json({
            success: true,
            message: `Principal ${principalLocked ? 'locked' : 'unlocked'} for all accounts successfully`,
            modifiedCount: result.modifiedCount
        });
    } catch (error) {
        console.error('Toggle all principal lock error:', error);
        res.status(500).json({
            success: false,
            message: 'Error toggling principal lock for all accounts'
        });
    }
};