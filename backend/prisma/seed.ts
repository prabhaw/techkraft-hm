/**
 * Prisma seed script
 *
 * Seeds the database with:
 *   - Roles (admin, user)
 *   - Users: John Doe, Prabhaw Soti
 *   - 10 movies (Man, Logic On, ...), each with a 10 x 6 seat matrix
 *
 * Run with:  pnpm run db:seed
 *
 * The script is idempotent: re-running it updates the same rows instead of
 * creating duplicates.
 */

import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from '../src/generated/prisma/client.js';
import { BCRYPT_SALT_ROUNDS, SEAT_MATRIX } from '../src/constants/config.constants.js';

// The same driver adapter the app uses (see src/config/prisma.config.ts).
const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL as string });
const prisma = new PrismaClient({ adapter });

/** Seat matrix dimensions: 10 rows x 6 columns. */
const ROWS = SEAT_MATRIX.ROWS;
const COLS = SEAT_MATRIX.COLS;

/** Shared password for every seeded user. */
const DEFAULT_PASSWORD = 'Password@123';

const USERS = [
  { firstName: 'John', lastName: 'Doe', email: 'john.doe@example.com', role: 'admin' },
  { firstName: 'Prabhaw', lastName: 'Soti', email: 'prabhaw.soti@example.com', role: 'user' },
];

const MOVIES = [
  { name: 'Man', start: new Date('2026-01-01'), currentActive: true },
  { name: 'Logic On', start: new Date('2026-02-01'), currentActive: true },
  { name: 'The Last Run', start: new Date('2026-03-01'), currentActive: true },
  { name: 'Midnight City', start: new Date('2026-04-01'), currentActive: true },
  { name: 'Silent Harbor', start: new Date('2026-05-01'), currentActive: true },
  { name: 'Broken Circuit', start: new Date('2026-06-01'), currentActive: true },
  { name: 'Urban Legends', start: new Date('2026-07-01'), currentActive: true },
  { name: 'Echoes of Tomorrow', start: new Date('2026-08-01'), currentActive: true },
  { name: 'The Final Reel', start: new Date('2026-09-01'), currentActive: false },
  { name: 'Cosmic Drift', start: new Date('2026-10-01'), currentActive: false },
];

/**
 * Seed roles.
 */
const seedRoles = async () => {
  const roles = await Promise.all(
    ['admin', 'user'].map(name =>
      prisma.roles.upsert({
        where: { name },
        update: { active: true },
        create: { name, active: true },
      }),
    ),
  );
  return roles;
};

/**
 * Seed users, each linked to a role.
 */
const seedUsers = async (roleIds: Record<string, string>) => {
  const users = await Promise.all(
    USERS.map(user =>
      prisma.user.upsert({
        where: { email: user.email },
        update: {
          firstName: user.firstName,
          lastName: user.lastName,
          roleId: roleIds[user.role],
          active: true,
        },
        create: {
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          roleId: roleIds[user.role],
          active: true,
        },
      }),
    ),
  );
  return users;
};

/**
 * Seed movies together with their 10 x 6 seat matrix.
 *
 * The seat matrix is created with createMany + skipDuplicates so re-running the
 * seed does not violate the @@unique([movieId, row, col]) constraint.
 */
const seedMoviesAndSeats = async () => {
  for (const movie of MOVIES) {
    const created = await prisma.movie.upsert({
      where: { name: movie.name },
      update: {
        start: movie.start,
        currentActive: movie.currentActive,
      },
      create: {
        name: movie.name,
        start: movie.start,
        currentActive: movie.currentActive,
      },
    });

    // Build the full 10 x 6 matrix (60 seats).
    const seats = [];
    for (let row = 1; row <= ROWS; row++) {
      for (let col = 1; col <= COLS; col++) {
        seats.push({ movieId: created.id, row, col });
      }
    }

    const result = await prisma.seatArrangement.createMany({
      data: seats,
      skipDuplicates: true,
    });

    console.log(
      `🎬 ${movie.name}: ${ROWS}x${COLS} seat matrix (${result.count} seats created, ${seats.length - result.count} already existed)`,
    );
  }
};

/**
 * Main entry point.
 */
const main = async () => {
  console.log('🌱 Seeding database...');

  const roles = await seedRoles();
  const roleIds = Object.fromEntries(roles.map(role => [role.name, role.id]));
  console.log(`👥 Roles: ${roles.map(r => r.name).join(', ')}`);

  const users = await seedUsers(roleIds);
  console.log(
    `👤 Users: ${users.map(u => `${u.firstName} ${u.lastName} <${u.email}>`).join(', ')}`,
  );
  console.log(`🔑 Password for all seeded users: ${DEFAULT_PASSWORD}`);

  await seedMoviesAndSeats();

  console.log('✅ Seed complete.');
};

main()
  .catch(error => {
    console.error('❌ Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
