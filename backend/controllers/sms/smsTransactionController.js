const { Transaction, CoreUser } = require('../../models/core');
const { SmsUser } = require('../../models/sms');
const smsWalletService = require('../../services/smsWalletService');
const { Op } = require('sequelize');
const { getVisibleTenantIds } = require('../../utils/scopeHelper');
const { parsePagination, paginated } = require('../../utils/pagination');

exports.list = async (req, res) => {
  try {
    const { userId, type, startDate, endDate } = req.query;

    let targetUserId = userId || req.user.id;

    if (userId && req.user.role !== 'super_admin' && req.user.role !== 'user') {
      const targetUser = await SmsUser.findByPk(userId);
      const visibleTenantIds = await getVisibleTenantIds(SmsUser, req.user);
      if (!targetUser || !visibleTenantIds.includes(targetUser.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    if (userId && req.user.role === 'user' && parseInt(userId) !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const wallet = await smsWalletService.getOrCreateWallet(targetUserId);

    const where = { walletId: wallet.id, portal: 'sms' };
    if (type) where.type = type;
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt[Op.gte] = new Date(startDate);
      if (endDate) where.createdAt[Op.lte] = new Date(endDate);
    }

    const pagination = parsePagination(req.query);
    const { rows: transactions, count } = await Transaction.findAndCountAll({
      where,
      include: [
        { model: CoreUser, as: 'performer', attributes: ['id', 'name', 'email', 'role'] },
      ],
      order: [['createdAt', 'DESC']],
      limit: pagination.limit,
      offset: pagination.offset,
    });

    res.json({ ...paginated(transactions, count, pagination), wallet });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
