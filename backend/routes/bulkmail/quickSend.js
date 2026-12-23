const router = require('express').Router();
const ctrl = require('../../controllers/bulkmail/bmCampaignController');
const { bmAuthenticate } = require('../../middleware/bmAuth');

router.post('/quick', bmAuthenticate, ctrl.quickSend);
router.post('/group', bmAuthenticate, ctrl.groupSend);
router.post('/round-robin', bmAuthenticate, ctrl.roundRobinSend);

module.exports = router;
