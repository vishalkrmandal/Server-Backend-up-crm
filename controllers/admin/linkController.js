// Backend\controllers\admin\linkController.js
const Link = require('../../models/admin/Link');

// Get platform links
exports.getLinks = async (req, res) => {
    try {
        const links = await Link.getSingleton();
        res.status(200).json({
            success: true,
            data: links
        });
    } catch (error) {
        console.error('Error fetching links:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch platform links'
        });
    }
};

// Update platform links
exports.updateLinks = async (req, res) => {
    try {
        const { playStore, appStore, desktop, mac, webPlatform } = req.body;
        const userId = req.user.id;

        const links = await Link.getSingleton();

        // Update only provided fields
        if (playStore !== undefined) links.playStore = playStore;
        if (appStore !== undefined) links.appStore = appStore;
        if (desktop !== undefined) links.desktop = desktop;
        if (mac !== undefined) links.mac = mac;
        if (webPlatform !== undefined) links.webPlatform = webPlatform;

        links.updatedBy = userId;
        await links.save();

        res.status(200).json({
            success: true,
            message: 'Platform links updated successfully',
            data: links
        });
    } catch (error) {
        console.error('Error updating links:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to update platform links'
        });
    }
};

// Delete specific link
exports.deleteLink = async (req, res) => {
    try {
        const { platform } = req.params;
        const validPlatforms = ['playStore', 'appStore', 'desktop', 'mac', 'webPlatform'];

        if (!validPlatforms.includes(platform)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid platform'
            });
        }

        const links = await Link.getSingleton();
        links[platform] = '';
        links.updatedBy = req.user.id;
        await links.save();

        res.status(200).json({
            success: true,
            message: `${platform} link deleted successfully`,
            data: links
        });
    } catch (error) {
        console.error('Error deleting link:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to delete link'
        });
    }
};