import 'dotenv/config';
import { connectDatabase, nextUserId } from '../src/database.mjs';
import { hashPassword } from '../src/security.mjs';

if (process.env.NODE_ENV === 'production') {
  throw new Error('The public demo customer must not be seeded in production.');
}

const { client, collections } = await connectDatabase(process.env);
try {
  const email = 'customer@driveeasy.com';
  const exists = await collections.users.findOne({ emailLower: email });
  if (exists) {
    console.log('Demo customer already exists; no changes were made.');
  } else {
    const fields = await hashPassword('customer123');
    const id = await nextUserId(collections.counters);
    await collections.users.insertOne({
      id,
      name: 'DriveEasy Demo Customer',
      email,
      emailLower: email,
      phone: '9876543210',
      sessionVersion: 0,
      ...fields,
      createdAt: new Date(),
      updatedAt: new Date()
    });
    console.log('Demo customer created: customer@driveeasy.com');
    console.log('Demo password: customer123');
    console.log('Use an email address you control to test real password-reset delivery.');
  }
} finally {
  await client.close();
}
