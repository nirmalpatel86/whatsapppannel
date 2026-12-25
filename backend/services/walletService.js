const { User } = require('../models');
const { createWalletService } = require('./coreWalletEngine');

// Meta Cloud API pricing (per message, in INR)
// Based on Meta's latest pricing for India region
const META_PRICING = {
  marketing: 0.7720,
  utility: 0.3500,
  authentication: 0.3500,
  service: 0.3500,
  text_only: 0.5000,
};

const getMessageCost = (category = 'text_only') => {
  return META_PRICING[category] || META_PRICING.text_only;
};

const engine = createWalletService({
  LocalUserModel: User,
  portal: 'whatsapp',
  getDefaultCost: getMessageCost,
});

module.exports = {
  META_PRICING,
  getMessageCost,
  getOrCreateWallet: engine.getOrCreateWallet,
  recharge: engine.recharge,
  deductForMessage: engine.deductForMessage,
  checkBalance: engine.checkBalance,
  getRate: engine.getRate,
};
