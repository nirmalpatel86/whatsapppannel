const { SmsUser } = require('../models/sms');
const { createWalletService } = require('./coreWalletEngine');

// SMS has no flat per-category price — the real per-SMS cost comes from the sender's
// SmsRoute.costPerSms (or an admin's DeductionRate override), always passed in by the
// caller as the `fallbackCost`/`cost` argument. This default only applies if neither
// is supplied.
const engine = createWalletService({
  LocalUserModel: SmsUser,
  portal: 'sms',
  getDefaultCost: () => 0,
});

module.exports = {
  getOrCreateWallet: engine.getOrCreateWallet,
  recharge: engine.recharge,
  deductForMessage: engine.deductForMessage,
  checkBalance: engine.checkBalance,
  getRate: engine.getRate,
};
