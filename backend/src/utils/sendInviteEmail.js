const nodemailer = require('nodemailer');

/**
 * Builds an invite link from CLIENT_URL and delivers it via SMTP,
 * or prints the link to console in non-production environments if SMTP is unconfigured.
 */
const sendInviteEmail = async ({ toEmail, inviterName, tripTitle, role, token }) => {
  const isProd = process.env.NODE_ENV === 'production';
  const clientUrl = process.env.CLIENT_URL || (!isProd ? 'http://localhost:5173' : '');

  if (!clientUrl) {
    throw new Error('CLIENT_URL environment variable is required to build invite links');
  }

  const baseUrl = clientUrl.replace(/\/$/, '');
  const inviteUrl = `${baseUrl}/invites/${token}`;

  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    if (!isProd) {
      console.log(
        `[Invite Email (dev fallback)] To: ${toEmail} | Trip: "${tripTitle}" | Role: ${role} | Link: ${inviteUrl}`
      );
      return { delivered: false, devFallback: true, inviteUrl };
    }
    throw new Error('SMTP_USER and SMTP_PASS must be configured in production');
  }

  const port = Number(process.env.SMTP_PORT) || 587;
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });

  await transporter.sendMail({
    from: process.env.SMTP_FROM || `"WanderPlan" <${process.env.SMTP_USER}>`,
    to: toEmail,
    subject: `${inviterName} invited you to "${tripTitle}" on WanderPlan`,
    text: `You have been invited by ${inviterName} to join "${tripTitle}" as a ${role}.\n\nAccept your invitation (valid for 7 days): ${inviteUrl}\n`,
    html: `
      <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; color: #1e293b;">
        <h2 style="color: #4f46e5;">You're invited to collaborate on WanderPlan</h2>
        <p><strong>${inviterName}</strong> invited you to join <strong>${tripTitle}</strong> as a <strong>${role}</strong>.</p>
        <p style="margin: 24px 0;">
          <a href="${inviteUrl}" style="background-color: #4f46e5; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: 600;">
            Accept Invitation
          </a>
        </p>
        <p style="font-size: 12px; color: #64748b;">This invitation expires in 7 days. If the button doesn't work, copy this link:<br/>${inviteUrl}</p>
      </div>
    `
  });

  return { delivered: true, devFallback: false, inviteUrl };
};

module.exports = { sendInviteEmail };
