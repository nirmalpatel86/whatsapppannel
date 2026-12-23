const router = require('express').Router();
const coreAuthController = require('../controllers/coreAuthController');
const accessRequestController = require('../controllers/accessRequestController');
const { loginLimiter } = require('../middleware/rateLimiter');
const { coreAuthenticate } = require('../middleware/coreAuth');

// Single login for all three portals — no portal chosen up front.
router.post('/login', loginLimiter, coreAuthController.login);
// Portal-agnostic: takes whichever portal's token the caller currently holds.
router.post('/switch-portal', loginLimiter, coreAuthController.switchPortal);

// Asking for access to a portal the caller doesn't have yet.
router.post('/access-requests', coreAuthenticate, accessRequestController.create);
router.get('/access-requests/mine', coreAuthenticate, accessRequestController.mine);

module.exports = router;
