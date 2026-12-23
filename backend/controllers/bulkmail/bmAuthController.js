const { BmUser, BmCompany } = require('../../models/bulkmail');
const bmWalletService = require('../../services/bmWalletService');
const { createPortalAuthController } = require('../../services/portalAuthController');

module.exports = createPortalAuthController({
  portal: 'bulkmail',
  LocalUserModel: BmUser,
  LocalCompanyModel: BmCompany,
  walletService: bmWalletService,
});
