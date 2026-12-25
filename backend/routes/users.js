const router = require('express').Router();
const userController = require('../controllers/userController');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);
router.get('/', authorize('super_admin', 'admin', 'reseller'), userController.list);
router.post('/', authorize('super_admin', 'admin', 'reseller'), userController.create);
router.put('/:id', authorize('super_admin', 'admin', 'reseller'), userController.update);
router.post('/:id/impersonate', authorize('super_admin', 'admin', 'reseller'), userController.impersonate);
router.delete('/:id', authorize('super_admin', 'admin', 'reseller'), userController.remove);
router.delete('/:id/purge', authorize('super_admin', 'admin'), userController.purge);

module.exports = router;
