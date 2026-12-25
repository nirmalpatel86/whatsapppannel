const { BmUser } = require('../models/bulkmail');
const { createWalletService } = require('./coreWalletEngine');

const COST_PER_EMAIL = 0.10;

const engine = createWalletService({
  LocalUserModel: BmUser,
  portal: 'bulkmail',
  getDefaultCost: () => COST_PER_EMAIL,
});

module.exports = {
  COST_PER_EMAIL,
  getOrCreateWallet: engine.getOrCreateWallet,
  recharge: engine.recharge,
  deductForMessage: engine.deductForMessage,
  checkBalance: engine.checkBalance,
  getRate: engine.getRate,
};
