const bmWalletService = require('../../services/bmWalletService');
const { resolveSmtp } = require('../../services/bmSmtpResolver');
const nodemailer = require('nodemailer');

exports.sendEmail = async (req, res) => {
  try {
    const { to, subject, message } = req.body;
    if (!to || !subject || !message) {
      return res.status(400).json({ success: false, error: 'to, subject and message are required' });
    }

    const apiKeyRecord = req.apiKeyRecord;
    const sender = apiKeyRecord.BmSender;
    if (!sender || !sender.BmSmtp) {
      return res.status(400).json({ success: false, error: 'No sender/SMTP configured for this API key' });
    }

    const rate = await bmWalletService.getRate(apiKeyRecord.userId);
    const wallet = await bmWalletService.getOrCreateWallet(apiKeyRecord.userId);
    if (wallet.balance < rate) {
      return res.status(402).json({ success: false, error: 'Insufficient balance', balance: wallet.balance });
    }

    const smtp = await resolveSmtp(apiKeyRecord.userId, 'api', sender.BmSmtp);
    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure === 'ssl',
      auth: { user: smtp.username, pass: smtp.password },
      ...(smtp.secure === 'tls' && { tls: { rejectUnauthorized: false } }),
    });

    await transporter.sendMail({
      from: `"${sender.name}" <${sender.email}>`,
      replyTo: sender.replyEmail || sender.email,
      to,
      subject,
      html: message,
    });

    const deduction = await bmWalletService.deductForMessage({
      userId: apiKeyRecord.userId,
      recipientPhone: to,
      cost: rate,
      description: `API send to ${to}`,
    });
    await apiKeyRecord.update({ lastUsedAt: new Date() });

    res.json({
      success: true,
      message: 'Email sent successfully',
      to,
      cost: deduction.cost,
      balance: deduction.wallet.balance,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

