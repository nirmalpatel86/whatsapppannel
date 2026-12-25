const router = require('express').Router();
const metaCloudController = require('../controllers/metaCloudController');
const { authenticate } = require('../middleware/auth');

// Meta calls these without any auth header — must stay public.
router.get('/webhook', metaCloudController.verifyWebhook);
router.post('/webhook', metaCloudController.receiveWebhook);

router.use(authenticate);
router.get('/webhook-info', metaCloudController.webhookInfo);
router.post('/connect', metaCloudController.connect);

module.exports = router;
