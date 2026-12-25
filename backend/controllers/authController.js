const { User, Company } = require('../models');
const walletService = require('../services/walletService');
const { createPortalAuthController } = require('../services/portalAuthController');

module.exports = createPortalAuthController({
  portal: 'whatsapp',
  LocalUserModel: User,
  LocalCompanyModel: Company,
  walletService,
});
