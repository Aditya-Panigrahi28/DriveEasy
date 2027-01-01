import nodemailer from 'nodemailer';
import { safeEmailHtml } from './security.mjs';

export function createMailer(env = process.env) {
  const host = env.SMTP_HOST?.trim();
  const port = Number(env.SMTP_PORT || 587);
  const user = env.SMTP_USER?.trim();
  const pass = env.SMTP_PASS;
  const from = env.SMTP_FROM?.trim() || user;
  const configured = Boolean(host && Number.isInteger(port) && port > 0 && port < 65_536 && user && pass && from);

  const transporter = configured
    ? nodemailer.createTransport({
        host,
        port,
        secure: port === 465 || env.SMTP_SECURE === 'true',
        requireTLS: port !== 465 && env.SMTP_SECURE !== 'true',
        auth: { user, pass },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
        tls: { minVersion: 'TLSv1.2' }
      })
    : null;

  return {
    configured,
    async verify() {
      if (!transporter) return false;
      await transporter.verify();
      return true;
    },
    async sendPasswordReset({ email, name, resetUrl, expiresMinutes }) {
      if (!transporter) throw new Error('SMTP is not configured.');
      const safeName = safeEmailHtml(name || 'DriveEasy customer');
      await transporter.sendMail({
        from,
        to: email,
        subject: 'Reset your DriveEasy password',
        text: `Hello ${name || 'DriveEasy customer'},\n\nUse this one-time link to reset your DriveEasy password:\n${resetUrl}\n\nThis link expires in ${expiresMinutes} minutes. If you did not request this, you can ignore this email.\n\nDriveEasy Support`,
        html: `<!doctype html><html><body style="margin:0;background:#f4f7fb;font-family:Arial,sans-serif;color:#10213c"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 12px"><tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border:1px solid #e4eaf2;border-radius:16px;overflow:hidden"><tr><td style="background:#0b1b33;color:#fff;padding:22px 28px;font-size:20px;font-weight:700">DriveEasy</td></tr><tr><td style="padding:32px 28px"><p>Hello ${safeName},</p><h1 style="font-size:24px;margin:8px 0 14px">Reset your password</h1><p style="color:#52627a;line-height:1.6">We received a request to reset the password for your DriveEasy account. Use the button below to choose a new password.</p><p style="margin:28px 0"><a href="${resetUrl}" style="display:inline-block;background:#2671ee;color:#fff;text-decoration:none;padding:13px 22px;border-radius:8px;font-weight:700">Reset password</a></p><p style="color:#687890;font-size:13px;line-height:1.6">This one-time link expires in ${expiresMinutes} minutes. If you did not request a password reset, you can safely ignore this email.</p><p style="color:#687890;font-size:12px;line-height:1.6">If the button does not work, copy this address into your browser:<br><a href="${resetUrl}" style="color:#2671ee;word-break:break-all">${resetUrl}</a></p></td></tr></table><p style="color:#8a96a8;font-size:11px">DriveEasy Support · This is an automated message.</p></td></tr></table></body></html>`
      });
    },
    async sendPasswordChanged({ email, name }) {
      if (!transporter) return;
      await transporter.sendMail({
        from,
        to: email,
        subject: 'Your DriveEasy password was changed',
        text: `Hello ${name || 'DriveEasy customer'},\n\nThe password for your DriveEasy account was changed. If you did not make this change, contact the site administrator immediately.\n\nDriveEasy Support`,
        html: `<p>Hello ${safeEmailHtml(name || 'DriveEasy customer')},</p><p>The password for your DriveEasy account was changed.</p><p>If you did not make this change, contact the site administrator immediately.</p><p>DriveEasy Support</p>`
      });
    }
  };
}
