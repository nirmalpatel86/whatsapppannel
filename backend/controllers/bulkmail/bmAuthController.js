const { BmUser } = require('../../models/bulkmail');
const bmWalletService = require('../../services/bmWalletService');
const { createPortalAuthController } = require('../../services/portalAuthController');

module.exports = createPortalAuthController({
  portal: 'bulkmail',
  LocalUserModel: BmUser,
  walletService: bmWalletService,
});
