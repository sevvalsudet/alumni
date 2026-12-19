// services/mailService.js
// 📧 External Services (Outservices) Layer - Transactional Mail Service (Mailtrap Live SMTP / Nodemailer)

require('dotenv').config();
const nodemailer = require('nodemailer');

const PLACEHOLDER_PASSWORDS = new Set([
    '',
    'your_mailtrap_api_token_here',
    'PASTE_YOUR_MAILTRAP_API_TOKEN_HERE'
]);

function isMailConfigured() {
    if (process.env.MAIL_ENABLED === 'false') return false;
    const pass = (process.env.MAIL_PASS || '').trim();
    return pass.length > 0 && !PLACEHOLDER_PASSWORDS.has(pass);
}

function createTransporter() {
    const port = Number(process.env.MAIL_PORT) || 587;
    return nodemailer.createTransport({
        host: process.env.MAIL_HOST || 'live.smtp.mailtrap.io',
        port,
        secure: port === 465,
        connectionTimeout: 5000,
        greetingTimeout: 5000,
        socketTimeout: 5000,
        auth: {
            user: process.env.MAIL_USER || 'api',
            pass: (process.env.MAIL_PASS || '').trim()
        }
    });
}

function getFromAddress() {
    return process.env.MAIL_FROM || 'Alumni Platform <hello@demomailtrap.co>';
}

// Apple-minimalist HTML email wrapper
function wrapEmailTemplate({ title, badge, bodyHtml }) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
</head>
<body style="margin:0;padding:32px 16px;background:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1d1d1f;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e5e5ea;border-radius:20px;overflow:hidden;">
    <div style="padding:28px 32px 20px;border-bottom:1px solid #f0f0f3;">
      <div style="font-size:12px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:#6e6e73;margin-bottom:6px;">
        🎓 Alumni Tracking Platform ${badge ? `• ${badge}` : ''}
      </div>
      <h1 style="margin:0;font-size:22px;font-weight:700;letter-spacing:-0.02em;color:#1d1d1f;">
        ${title}
      </h1>
    </div>
    <div style="padding:24px 32px;font-size:15px;line-height:1.6;color:#1d1d1f;">
      ${bodyHtml}
    </div>
    <div style="padding:18px 32px;background:#f5f5f7;border-top:1px solid #e5e5ea;font-size:12px;color:#6e6e73;">
      This automated notification was dispatched by Alumni Tracking Platform via Mailtrap SMTP.
    </div>
  </div>
</body>
</html>`;
}

const mailService = {
    /**
     * Check whether Mailtrap SMTP credentials are configured
     */
    isConfigured: isMailConfigured,

    /**
     * Verify SMTP connectivity
     */
    verifyConnection: async () => {
        if (!isMailConfigured()) {
            return { ok: false, reason: 'MAIL_PASS is not configured in .env' };
        }
        try {
            const transporter = createTransporter();
            await transporter.verify();
            return { ok: true };
        } catch (err) {
            return { ok: false, reason: err.message };
        }
    },

    /**
     * Core outbound email sender (non-blocking safe wrapper)
     */
    sendMail: async ({ to, subject, text, html }) => {
        if (!to) {
            return { sent: false, skipped: true, reason: 'Missing recipient address' };
        }

        if (!isMailConfigured()) {
            console.log(`📧 [MailService] Skipped (MAIL_PASS not set in .env) -> To: ${to} | Subject: ${subject}`);
            return { sent: false, skipped: true, reason: 'MAIL_PASS not configured in .env' };
        }

        try {
            const transporter = createTransporter();
            const info = await transporter.sendMail({
                from: getFromAddress(),
                to,
                subject,
                text,
                html
            });
            console.log(`📧 [MailService] Sent -> To: ${to} | Subject: "${subject}" | MessageId: ${info.messageId}`);
            return { sent: true, messageId: info.messageId, response: info.response };
        } catch (err) {
            console.error(`📧 [MailService] Error sending to ${to}:`, err.message);
            return { sent: false, error: err.message };
        }
    },

    /**
     * 1. Welcome email sent upon new member registration
     */
    sendWelcomeEmail: async (user) => {
        if (!user || !user.email) return { sent: false, skipped: true };

        const subject = `Welcome to Alumni Platform, ${user.name}!`;
        const text = `Hi ${user.name},\n\nWelcome to the Alumni Tracking & Networking Platform! Your ${user.role} profile (${user.department || 'Member'}) is now active.\n\nBest regards,\nAlumni Platform`;
        const html = wrapEmailTemplate({
            title: `Welcome, ${user.name}!`,
            badge: user.role,
            bodyHtml: `
                <p style="margin-top:0;">Your verified <strong>${user.role}</strong> account on the Alumni Tracking &amp; Networking Platform is now active.</p>
                <div style="background:#f5f5f7;border-radius:12px;padding:14px 18px;margin:18px 0;font-size:14px;">
                    <div><strong>Role:</strong> ${user.role}</div>
                    <div><strong>Department:</strong> ${user.department || '—'}</div>
                    <div><strong>Email:</strong> ${user.email}</div>
                </div>
                <p style="margin-bottom:0;">You can now explore career opportunities, connect with fellow alumni, and manage your profile.</p>
            `
        });

        return mailService.sendMail({ to: user.email, subject, text, html });
    },

    /**
     * 2. Confirmation email when a candidate applies for a job
     */
    sendApplicationSubmittedEmail: async ({ applicant, job }) => {
        if (!applicant || !applicant.email || !job) return { sent: false, skipped: true };

        const subject = `Application Received: ${job.title} at ${job.company}`;
        const text = `Hi ${applicant.name},\n\nYour application for "${job.title}" at ${job.company} has been submitted and is currently Pending review.\n\nBest regards,\nAlumni Platform`;
        const html = wrapEmailTemplate({
            title: 'Application Submitted',
            badge: 'Career Portal',
            bodyHtml: `
                <p style="margin-top:0;">Hi <strong>${applicant.name}</strong>,</p>
                <p>We have received your application for the following opportunity:</p>
                <div style="background:#f5f5f7;border-radius:12px;padding:14px 18px;margin:18px 0;font-size:14px;">
                    <div><strong>Position:</strong> ${job.title}</div>
                    <div><strong>Company:</strong> ${job.company}</div>
                    <div><strong>Location:</strong> ${job.location || '—'}</div>
                    <div><strong>Stage:</strong> Pending Review</div>
                </div>
                <p style="margin-bottom:0;">You can track real-time evaluation updates from your profile page.</p>
            `
        });

        return mailService.sendMail({ to: applicant.email, subject, text, html });
    },

    /**
     * 3. Notification when an application's recruitment stage is updated
     */
    sendApplicationStatusEmail: async ({ applicant, job, status }) => {
        if (!applicant || !applicant.email) return { sent: false, skipped: true };

        const jobTitle = job ? job.title : 'your job application';
        const jobCompany = job ? job.company : 'Alumni Network';
        const subject = `Application Status Update: ${status} — ${jobTitle}`;
        const text = `Hi ${applicant.name},\n\nYour application status for "${jobTitle}" (${jobCompany}) has been updated to: ${status}.\n\nBest regards,\nAlumni Platform`;
        const html = wrapEmailTemplate({
            title: 'Application Status Updated',
            badge: status,
            bodyHtml: `
                <p style="margin-top:0;">Hi <strong>${applicant.name}</strong>,</p>
                <p>Your recruitment evaluation stage has been updated:</p>
                <div style="background:#f5f5f7;border-radius:12px;padding:14px 18px;margin:18px 0;font-size:14px;">
                    <div><strong>Position:</strong> ${jobTitle}</div>
                    <div><strong>Company:</strong> ${jobCompany}</div>
                    <div><strong>New Stage:</strong> <span style="display:inline-block;padding:2px 10px;border-radius:999px;background:#1d1d1f;color:#ffffff;font-size:12px;font-weight:600;">${status}</span></div>
                </div>
                <p style="margin-bottom:0;">Sign in to your profile to view the full application dossier.</p>
            `
        });

        return mailService.sendMail({ to: applicant.email, subject, text, html });
    },

    /**
     * 4. Password reset link email (Forgot Password flow)
     */
    sendPasswordResetEmail: async ({ user, resetUrl }) => {
        if (!user || !user.email || !resetUrl) return { sent: false, skipped: true };

        const subject = 'Reset Your Alumni Platform Password';
        const text = `Hi ${user.name},\n\nWe received a request to reset your Alumni Platform password.\nOpen the link below within 15 minutes to set a new password:\n\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.\n\nBest regards,\nAlumni Platform`;
        const html = wrapEmailTemplate({
            title: 'Reset Your Password',
            badge: 'Account Security',
            bodyHtml: `
                <p style="margin-top:0;">Hi <strong>${user.name}</strong>,</p>
                <p>We received a request to reset the password for your Alumni Platform account (<strong>${user.email}</strong>).</p>
                <div style="text-align:center;margin:26px 0;">
                    <a href="${resetUrl}" style="display:inline-block;padding:12px 28px;background:#1d1d1f;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:600;font-size:14.5px;">
                        Reset Password &rarr;
                    </a>
                </div>
                <p style="font-size:13px;color:#6e6e73;">This secure link expires in <strong>15 minutes</strong>. If the button does not work, copy and paste this URL into your browser:</p>
                <p style="font-size:12px;word-break:break-all;background:#f5f5f7;padding:10px 14px;border-radius:10px;color:#1d1d1f;">${resetUrl}</p>
                <p style="margin-bottom:0;font-size:13px;color:#6e6e73;">If you did not request a password reset, no action is needed.</p>
            `
        });

        return mailService.sendMail({ to: user.email, subject, text, html });
    },

    /**
     * 5. Security confirmation email after password has been successfully changed
     */
    sendPasswordChangedEmail: async (user) => {
        if (!user || !user.email) return { sent: false, skipped: true };

        const subject = 'Your Alumni Platform Password Was Changed';
        const text = `Hi ${user.name},\n\nYour Alumni Platform password has been successfully updated.\n\nIf you did not make this change, please contact an administrator immediately.\n\nBest regards,\nAlumni Platform`;
        const html = wrapEmailTemplate({
            title: 'Password Successfully Changed',
            badge: 'Account Security',
            bodyHtml: `
                <p style="margin-top:0;">Hi <strong>${user.name}</strong>,</p>
                <p>This is a confirmation that the password for your Alumni Platform account (<strong>${user.email}</strong>) has been successfully updated.</p>
                <div style="background:#f5f5f7;border-radius:12px;padding:14px 18px;margin:18px 0;font-size:14px;">
                    <div><strong>Account:</strong> ${user.email}</div>
                    <div><strong>Status:</strong> Password Updated ✓</div>
                </div>
                <p style="margin-bottom:0;font-size:13px;color:#6e6e73;">If you did not perform this change, please contact a platform administrator immediately.</p>
            `
        });

        return mailService.sendMail({ to: user.email, subject, text, html });
    },

    /**
     * 6. Moderation decision email when an Admin approves or rejects an Alumni submission
     */
    sendSubmissionApprovalEmail: async ({ user, itemType, title, status }) => {
        if (!user || !user.email) return { sent: false, skipped: true };

        const isApproved = status === 'Approved';
        const subject = `${itemType} ${isApproved ? 'Approved & Published' : 'Not Approved'}: ${title}`;
        const text = isApproved
            ? `Hi ${user.name},\n\nGreat news! Your ${itemType.toLowerCase()} "${title}" has been approved by an administrator and is now live on Alumni Platform.\n\nBest regards,\nAlumni Platform`
            : `Hi ${user.name},\n\nYour ${itemType.toLowerCase()} submission "${title}" was reviewed by an administrator and was not approved for publication.\n\nBest regards,\nAlumni Platform`;

        const badgeColor = isApproved ? '#248a3d' : '#d70015';
        const html = wrapEmailTemplate({
            title: isApproved ? `${itemType} Approved` : `${itemType} Not Approved`,
            badge: 'Moderation Update',
            bodyHtml: `
                <p style="margin-top:0;">Hi <strong>${user.name}</strong>,</p>
                <p>${isApproved
                    ? `Your ${itemType.toLowerCase()} submission has been reviewed and <strong>approved</strong> by an administrator. It is now live on the platform.`
                    : `Your ${itemType.toLowerCase()} submission was reviewed by an administrator and was <strong>not approved</strong> for publication.`}</p>
                <div style="background:#f5f5f7;border-radius:12px;padding:14px 18px;margin:18px 0;font-size:14px;">
                    <div><strong>Type:</strong> ${itemType}</div>
                    <div><strong>Title:</strong> ${title}</div>
                    <div><strong>Decision:</strong> <span style="display:inline-block;padding:2px 10px;border-radius:999px;background:${badgeColor};color:#ffffff;font-size:12px;font-weight:600;">${status}</span></div>
                </div>
                <p style="margin-bottom:0;">Thank you for contributing to the Alumni community.</p>
            `
        });

        return mailService.sendMail({ to: user.email, subject, text, html });
    },

    /**
     * 7. Email verification link on sign-up (24h single-use token)
     */
    sendVerificationEmail: async ({ user, verifyUrl }) => {
        if (!user || !user.email || !verifyUrl) return { sent: false, skipped: true };

        const subject = 'Verify Your Email — Istanbul University Alumni';
        const text = `Hi ${user.name},\n\nWelcome to the Istanbul University Alumni Network! Please verify your email address within 24 hours by opening the link below:\n\n${verifyUrl}\n\nIf you did not create this account, you can safely ignore this email.\n\nBest regards,\nIstanbul University Alumni`;
        const html = wrapEmailTemplate({
            title: 'Verify Your Email Address',
            badge: 'Account Verification',
            bodyHtml: `
                <p style="margin-top:0;">Hi <strong>${user.name}</strong>,</p>
                <p>Thank you for registering with the <strong>Istanbul University Alumni Network</strong>. Please confirm your email address to activate your account.</p>
                <div style="margin:24px 0;text-align:center;">
                    <a href="${verifyUrl}" style="display:inline-block;padding:12px 28px;background:#1d1d1f;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:600;font-size:14px;">Verify Email Address</a>
                </div>
                <p style="font-size:13px;color:#6e6e73;">This link expires in 24 hours and can only be used once.</p>
                <p style="font-size:12px;color:#86868b;word-break:break-all;">Direct link: ${verifyUrl}</p>
            `
        });

        return mailService.sendMail({ to: user.email, subject, text, html });
    }
};

module.exports = mailService;
