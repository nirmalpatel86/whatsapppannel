const { SmsCampaignMessage, SmsCampaign } = require('../../models/sms');
const { normalizeDlrStatus } = require('../../utils/smsDlrStatus');

// Public endpoint the carrier/SMSC calls back on once a message is actually delivered
// (or fails) at the handset, independent of and later than the original send response.
// Accepts GET or POST, query or body — gateways vary on both.
exports.receive = async (req, res) => {
  try {
    const params = { ...req.query, ...req.body };
    const providerMessageId = params.id || params.messageid || params.msgid || params.message_id || params.messageId;
    const rawStatus = params.status || params.dlr || params.stat || params.err;

    if (!providerMessageId) return res.status(400).send('Missing message id');

    const message = await SmsCampaignMessage.findOne({ where: { providerMessageId: String(providerMessageId) } });
    if (!message) return res.status(404).send('Unknown message id');

    // Idempotent: a duplicate or late-arriving DLR for a message whose final status is
    // already recorded must not increment the campaign's counters a second time.
    if (message.status !== 'sent') return res.status(200).send('OK');

    const normalized = normalizeDlrStatus(rawStatus);
    await message.update({ status: normalized, deliveredAt: new Date() });

    const counterField = normalized === 'delivered' ? 'deliveredCount' : 'failedCount';
    await SmsCampaign.increment(counterField, { where: { id: message.campaignId } });

    res.status(200).send('OK');
  } catch (err) {
    res.status(500).send('Error');
  }
};
