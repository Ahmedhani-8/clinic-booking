import 'dotenv/config';
import { Argon2PasswordHasher } from '../auth/password-hasher/argon2-password-hasher.js';
import { User, UserRole } from '../database/entities/user.entity.js';

async function seedAdmin(): Promise<void> {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;

  if (!email) {
    throw new Error('ADMIN_EMAIL is required');
  }
  if (typeof password !== 'string' || password.length === 0) {
    throw new Error('ADMIN_PASSWORD is required');
  }
  if (password.length < 8 || password.length > 128) {
    throw new Error('ADMIN_PASSWORD must be between 8 and 128 characters');
  }

  const { default: dataSource } = await import('../database/data-source.js');
  await dataSource.initialize();
  try {
    const users = dataSource.getRepository(User);
    if (await users.findOne({ where: { email } })) {
      return;
    }

    const passwordHash = await new Argon2PasswordHasher().hash(password);
    await users.save(
      users.create({
        name: 'Administrator',
        email,
        passwordHash,
        role: UserRole.ADMIN,
      }),
    );
  } finally {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  }
}

await seedAdmin();
