// Backend\routes\admin\linkRoutes.js
const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../../middlewares/auth');
const linkController = require('../../controllers/admin/linkController');

// All routes require admin/superadmin authentication
router.use(protect);
router.use(authorize('admin', 'superadmin'));

router.get('/', linkController.getLinks);
router.put('/', linkController.updateLinks);
router.delete('/:platform', linkController.deleteLink);

module.exports = router;