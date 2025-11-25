// Backend\controllers\admin\bannerController.js

const Banner = require('../../models/admin/Banner');
const path = require('path');
const fs = require('fs').promises;

// Get all banners
exports.getBanners = async (req, res) => {
    try {
        const banners = await Banner.find().sort({ createdAt: -1 });
        res.status(200).json({
            success: true,
            data: banners
        });
    } catch (error) {
        console.error('Error fetching banners:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch banners'
        });
    }
};

// Get active banners (for client)
exports.getActiveBanners = async (req, res) => {
    try {
        const banners = await Banner.find({ isActive: true }).sort({ createdAt: -1 });
        res.status(200).json({
            success: true,
            data: banners
        });
    } catch (error) {
        console.error('Error fetching active banners:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch banners'
        });
    }
};

// Upload banner
exports.uploadBanner = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: 'Please upload an image'
            });
        }

        const { size } = req.body;
        if (!size || !['small', 'medium', 'large', 'full'].includes(size)) {
            return res.status(400).json({
                success: false,
                message: 'Please provide valid size (small, medium, large, full)'
            });
        }

        const imageUrl = `/uploads/banners/${req.file.filename}`;

        const banner = await Banner.create({
            imageUrl,
            size,
            uploadedBy: req.user.id
        });

        res.status(201).json({
            success: true,
            message: 'Banner uploaded successfully',
            data: banner
        });
    } catch (error) {
        console.error('Error uploading banner:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to upload banner'
        });
    }
};

// Update banner
exports.updateBanner = async (req, res) => {
    try {
        const { id } = req.params;
        const { size, isActive } = req.body;

        const banner = await Banner.findById(id);
        if (!banner) {
            return res.status(404).json({
                success: false,
                message: 'Banner not found'
            });
        }

        // If new image is uploaded
        if (req.file) {
            // Delete old image
            const oldImagePath = path.join(__dirname, '../../', banner.imageUrl);
            try {
                await fs.unlink(oldImagePath);
            } catch (err) {
                console.error('Error deleting old image:', err);
            }
            banner.imageUrl = `/uploads/banners/${req.file.filename}`;
        }

        if (size) banner.size = size;
        if (isActive !== undefined) banner.isActive = isActive;
        banner.uploadedBy = req.user.id;

        await banner.save();

        res.status(200).json({
            success: true,
            message: 'Banner updated successfully',
            data: banner
        });
    } catch (error) {
        console.error('Error updating banner:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to update banner'
        });
    }
};

// Delete banner
exports.deleteBanner = async (req, res) => {
    try {
        const { id } = req.params;

        const banner = await Banner.findById(id);
        if (!banner) {
            return res.status(404).json({
                success: false,
                message: 'Banner not found'
            });
        }

        // Delete image file
        const imagePath = path.join(__dirname, '../../', banner.imageUrl);
        try {
            await fs.unlink(imagePath);
        } catch (err) {
            console.error('Error deleting image file:', err);
        }

        await Banner.findByIdAndDelete(id);

        res.status(200).json({
            success: true,
            message: 'Banner deleted successfully'
        });
    } catch (error) {
        console.error('Error deleting banner:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to delete banner'
        });
    }
};