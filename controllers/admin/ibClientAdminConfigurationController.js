// Backend\controllers\admin\ibClientAdminConfigurationController.js
const IBClientConfiguration = require('../../models/client/IBClientConfiguration');

const User = require('../../models/User');

const crypto = require('crypto');

// @desc    Admin creates IB configuration for user with parent relationship <- ib form
// @route   POST /api/admin/ib-configurations/create-with-parent
// @access  Private (Admin)
exports.adminCreateIBConfiguration = async (req, res) => {
    try {
        const { parentEmail, userEmail } = req.body;

        // Validate input
        if (!parentEmail || !userEmail) {
            return res.status(400).json({
                success: false,
                message: 'Both parent email and user email are required'
            });
        }

        if (parentEmail === userEmail) {
            return res.status(400).json({
                success: false,
                message: 'Parent and user cannot be the same'
            });
        }

        // Find both users
        const parentUser = await User.findOne({ email: parentEmail.toLowerCase().trim() });
        const user = await User.findOne({ email: userEmail.toLowerCase().trim() });

        // Check if users exist
        if (!parentUser) {
            return res.status(404).json({
                success: false,
                message: 'Parent user not found',
                field: 'parentEmail'
            });
        }

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found',
                field: 'userEmail'
            });
        }

        // Check email verification
        if (!parentUser.isEmailVerified || !user.isEmailVerified) {
            return res.status(400).json({
                success: false,
                message: 'Both users must have verified emails',
                verification: {
                    parentVerified: parentUser.isEmailVerified,
                    userVerified: user.isEmailVerified
                }
            });
        }

        // Check if user already has an active IB configuration
        const existingUserConfig = await IBClientConfiguration.findOne({ userId: user._id });
        if (existingUserConfig && existingUserConfig.status === 'active') {
            return res.status(400).json({
                success: false,
                message: 'User already has an active IB configuration'
            });
        }

        // Get or create parent IB configuration
        let parentIBConfig = await IBClientConfiguration.findOne({ userId: parentUser._id });

        // If parent doesn't have IB config OR has pending config without referral code, create/activate it
        if (!parentIBConfig || (parentIBConfig.status === 'pending' && !parentIBConfig.referralCode)) {
            // Generate unique referral code for parent
            let referralCode;
            let isUnique = false;
            let attempts = 0;
            const maxAttempts = 10;

            while (!isUnique && attempts < maxAttempts) {
                referralCode = crypto.randomBytes(3).toString('hex').toUpperCase();
                const existingCode = await IBClientConfiguration.findOne({ referralCode });
                if (!existingCode) {
                    isUnique = true;
                }
                attempts++;
            }

            if (!isUnique) {
                return res.status(500).json({
                    success: false,
                    message: 'Failed to generate unique referral code for parent'
                });
            }

            if (!parentIBConfig) {
                // Create new parent IB configuration
                const parentParentUser = await User.findById(parentUser._id);
                let parentParentIB = null;

                if (parentParentUser.referredBy) {
                    parentParentIB = await IBClientConfiguration.findOne({
                        referralCode: parentParentUser.referredBy
                    });
                }

                parentIBConfig = await IBClientConfiguration.create({
                    userId: parentUser._id,
                    referralCode,
                    parent: parentParentIB ? parentParentIB._id : null,
                    level: parentParentIB ? parentParentIB.level + 1 : 0,
                    referredBy: parentParentUser.referredBy,
                    status: 'active'
                });
            } else {
                // Update existing pending parent config
                parentIBConfig.referralCode = referralCode;
                parentIBConfig.status = 'active';
                await parentIBConfig.save();
            }
        }

        // Ensure parent has active status
        if (parentIBConfig.status !== 'active') {
            return res.status(400).json({
                success: false,
                message: 'Parent must have an active IB configuration'
            });
        }

        // Update user's referredBy field if not already set
        if (!user.referredBy) {
            user.referredBy = parentIBConfig.referralCode;
            await user.save();
        }

        // Create or update user IB configuration
        let userIBConfig;

        if (existingUserConfig) {
            // Update existing pending configuration
            existingUserConfig.referredBy = parentIBConfig.referralCode;
            existingUserConfig.parent = parentIBConfig._id;
            existingUserConfig.level = parentIBConfig.level + 1;
            existingUserConfig.status = 'pending';
            userIBConfig = await existingUserConfig.save();
        } else {
            // Create new user IB configuration
            userIBConfig = await IBClientConfiguration.create({
                userId: user._id,
                referralCode: null,
                referredBy: parentIBConfig.referralCode,
                IBbalance: 0,
                status: 'pending',
                level: parentIBConfig.level + 1,
                parent: parentIBConfig._id
            });
        }

        // Populate the response
        await userIBConfig.populate('userId', 'firstname lastname email');
        await userIBConfig.populate('parent');

        res.status(201).json({
            success: true,
            message: 'IB configuration created successfully',
            data: {
                userConfig: userIBConfig,
                parentConfig: {
                    referralCode: parentIBConfig.referralCode,
                    level: parentIBConfig.level
                }
            }
        });

    } catch (error) {
        console.error('Admin Create IB Configuration error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while creating IB configuration',
            error: error.message
        });
    }
};

// @desc    Search users by email for IB form
// @route   GET /api/admin/ib-configurations/search-users?email=xxx
// @access  Private (Admin)
exports.searchUsersByEmail = async (req, res) => {
    try {
        const { email } = req.query;

        if (!email || email.length < 2) {
            return res.status(400).json({
                success: false,
                message: 'Email query must be at least 2 characters'
            });
        }

        // Search users by email (case-insensitive, partial match)
        const users = await User.find({
            email: { $regex: email, $options: 'i' }
        })
            .select('firstname lastname email isEmailVerified')
            .limit(10);

        res.status(200).json({
            success: true,
            data: users
        });

    } catch (error) {
        console.error('Search users error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while searching users'
        });
    }
};
