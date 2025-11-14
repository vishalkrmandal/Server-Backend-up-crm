const Botx = require('../../models/Botx');
const Account = require('../../models/client/Account');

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
            .populate('rejectedBy', 'firstname lastname email');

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

        // Update request
        request.status = 'approved';
        request.isActive = true;
        request.approvedBy = req.user.id;
        request.approvedAt = new Date();
        await request.save();

        // Populate data
        await request.populate([
            { path: 'user', select: 'firstname lastname email' },
            { path: 'tradingAccount', select: 'mt5Account accountType balance' },
            { path: 'approvedBy', select: 'firstname lastname email' }
        ]);

        res.status(200).json({
            success: true,
            message: 'Botx request approved successfully',
            data: request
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
        const request = await Botx.findById(req.params.id);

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
            message: 'Server error',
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