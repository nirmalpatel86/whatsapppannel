const router = require('express').Router();
const coreAdminController = require('../controllers/coreAdminController');
const { coreAuthenticate, coreAuthorize } = require('../middleware/coreAuth');

router.use(coreAuthenticate);

router.get('/users', coreAuthorize('super_admin', 'admin', 'reseller'), coreAdminController.listUsers);
router.post('/users/:id/access', coreAuthorize('super_admin', 'admin', 'reseller'), coreAdminController.setAccess);
router.post('/users/:id/rate', coreAuthorize('super_admin', 'admin', 'reseller'), coreAdminController.setRate);

// Access-request notifications — super_admin/admin only.
router.get('/access-requests', coreAuthorize('super_admin', 'admin'), coreAdminController.listAccessRequests);
router.post('/access-requests/:id/resolve', coreAuthorize('super_admin', 'admin'), coreAdminController.resolveAccessRequest);

module.exports = router;
