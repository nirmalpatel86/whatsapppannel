const router = require('express').Router();
const templateController = require('../controllers/templateController');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);
router.get('/', templateController.list);
router.post('/', authorize('super_admin', 'admin', 'reseller', 'user'), templateController.create);
router.put('/:id', authorize('super_admin', 'admin', 'reseller', 'user'), templateController.update);
router.delete('/:id', authorize('super_admin', 'admin', 'reseller', 'user'), templateController.delete);
router.post('/:id/submit', authorize('super_admin', 'admin', 'reseller'), templateController.submit);
router.post('/sync', authorize('super_admin', 'admin', 'reseller'), templateController.sync);

module.exports = router;
