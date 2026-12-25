const router = require('express').Router();
const multer = require('multer');
const smsCampaignController = require('../../controllers/sms/smsCampaignController');
const { smsAuthenticate } = require('../../middleware/smsAuth');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

router.use(smsAuthenticate);
router.get('/', smsCampaignController.list);
router.post('/upload-preview', upload.single('file'), smsCampaignController.uploadPreview);
router.get('/:id', smsCampaignController.get);
router.post('/', smsCampaignController.create);
router.post('/calculate-sms', smsCampaignController.calculateSmsCount);
router.post('/:id/start', smsCampaignController.start);
router.post('/:id/pause', smsCampaignController.pause);
router.delete('/:id', smsCampaignController.delete);

module.exports = router;
