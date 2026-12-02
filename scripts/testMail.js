// scripts/testMail.js
// Standalone CLI script to test Mailtrap SMTP integration via services/mailService.js
// Usage: node scripts/testMail.js recipient@example.com

const mailService = require('../services/mailService');

const recipient = process.argv[2] || 'sevvalsude34@gmail.com';

(async () => {
    console.log(`📧 Testing Mailtrap connection & sending to: ${recipient}`);
    const result = await mailService.sendMail({
        to: recipient,
        subject: 'Alumni Platform — Mailtrap Integration Test',
        text: 'Hello! Your Alumni Platform Mailtrap outservice is configured and working properly.',
        html: '<h2>🎓 Alumni Platform</h2><p>Your <strong>Mailtrap Outservice</strong> (<code>services/mailService.js</code>) is integrated and working properly.</p>'
    });
    console.log('Result:', result);
    if (!result.sent) process.exit(1);
})();
