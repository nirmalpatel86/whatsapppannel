const { SmsUser, SmsCompany } = require('../../models/sms');
const smsWalletService = require('../../services/smsWalletService');
const { createPortalAuthController } = require('../../services/portalAuthController');

module.exports = createPortalAuthController({
  portal: 'sms',
  LocalUserModel: SmsUser,
  LocalCompanyModel: SmsCompany,
  walletService: smsWalletService,
});
