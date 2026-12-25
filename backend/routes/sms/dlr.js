const router = require('express').Router();
const smsDlrController = require('../../controllers/sms/smsDlrController');

// Public — carriers/SMSCs call this directly, with no auth of their own to offer.
router.get('/', smsDlrController.receive);
router.post('/', smsDlrController.receive);

module.exports = router;
