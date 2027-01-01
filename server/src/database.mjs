import { MongoClient } from 'mongodb';

export async function connectDatabase(env = process.env) {
  const uri = env.MONGODB_URI?.trim();
  const databaseName = env.MONGODB_DB?.trim();
  if (!uri || !databaseName) {
    throw new Error('MONGODB_URI and MONGODB_DB must be configured in server/.env.');
  }

  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 8_000,
    connectTimeoutMS: 8_000,
    maxPoolSize: 10,
    minPoolSize: 0
  });

  try {
    await client.connect();
    const db = client.db(databaseName);
    await db.command({ ping: 1 });

    const users = db.collection('users');
    const sessions = db.collection('sessions');
    const counters = db.collection('counters');

    await Promise.all([
      users.createIndex({ emailLower: 1 }, { unique: true, name: 'users_email_lower_unique' }),
      users.createIndex({ id: 1 }, { unique: true, name: 'users_public_id_unique' }),
      users.createIndex({ passwordResetTokenHash: 1 }, {
        unique: true,
        sparse: true,
        name: 'users_password_reset_token_unique'
      }),
      sessions.createIndex({ tokenHash: 1 }, { unique: true, name: 'sessions_token_hash_unique' }),
      sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'sessions_expiry_ttl' })
    ]);

    // Expired reset hashes are invalid in the route query and are also
    // removed opportunistically at API startup to avoid retaining stale data.
    await users.updateMany(
      { passwordResetExpiresAt: { $lte: new Date() } },
      { $unset: { passwordResetTokenHash: '', passwordResetExpiresAt: '', passwordResetRequestedAt: '' } }
    );

    return { client, db, collections: { users, sessions, counters } };
  } catch (error) {
    await client.close().catch(() => {});
    throw error;
  }
}

export async function nextUserId(counters) {
  const document = await counters.findOneAndUpdate(
    { _id: 'customer-user-id' },
    { $inc: { value: 1 } },
    { upsert: true, returnDocument: 'after' }
  );
  if (!document || !Number.isSafeInteger(document.value) || document.value < 1) {
    throw new Error('Could not allocate a customer account ID.');
  }
  return document.value;
}
