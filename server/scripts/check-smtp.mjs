import 'dotenv/config';
import { createMailer } from '../src/mailer.mjs';

const mailer = createMailer(process.env);
if (!mailer.configured) {
  console.error('SMTP is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and SMTP_FROM in server/.env.');
  process.exitCode = 1;
} else {
  try {
    await mailer.verify();
    console.log('SMTP connection verified successfully.');
  } catch (error) {
    console.error('SMTP verification failed:', error?.message || 'Unknown SMTP error');
    process.exitCode = 1;
  }
}
