import 'dotenv/config';
import { connectDatabase } from './database.mjs';
import { createMailer } from './mailer.mjs';
import { createApp } from './app.mjs';
import { validateServerConfig } from './config.mjs';

const port = Number(process.env.PORT || 4000);
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error('PORT must be a valid TCP port.');
}

const mailer = createMailer(process.env);
validateServerConfig(process.env, mailer.configured);
const { client, db, collections } = await connectDatabase(process.env);
const app = createApp({ db, collections, env: process.env, mailer });
const host = process.env.HOST?.trim() || '127.0.0.1';
const server = app.listen(port, host, () => {
  console.log(`DriveEasy API listening on http://${host}:${port}`);
  console.log(`MongoDB database connected: ${db.databaseName}`);
  console.log(`SMTP password-reset email configured: ${mailer.configured ? 'yes' : 'no'}`);
});

async function shutdown(signal) {
  console.log(`${signal} received. Shutting down DriveEasy API...`);
  server.close(async () => {
    await client.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
