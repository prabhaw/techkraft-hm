/**
 * Prisma seed script
 *
 * Seeds the database with:
 *   - Roles (admin, user)
 *   - Users with prepaid wallet balances: $500, $200, $50, $10 and $2
 *   - 10 concerts, each with a 10 x 6 seat matrix where row 1 is VIP ($100),
 *     rows 2-4 are Front Row ($50) and rows 5-10 are GA ($10)
 *
 * Run with:  pnpm run db:seed
 *
 * The script is idempotent: re-running it updates the same rows instead of
 * creating duplicates.
 */

import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from '../src/generated/prisma/client.js';
import { BCRYPT_SALT_ROUNDS, SEAT_MATRIX, tierForRow } from '../src/constants/config.constants.js';

// The same driver adapter the app uses (see src/config/prisma.config.ts).
const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL as string });
const prisma = new PrismaClient({ adapter });

/** Seat matrix dimensions: 10 rows x 6 columns. */
const ROWS = SEAT_MATRIX.ROWS;
const COLS = SEAT_MATRIX.COLS;

/** Shared password for every seeded user. */
const DEFAULT_PASSWORD = 'Password@123';

// Wallet balances are integer USD cents. The five seeded customers can afford
// very different amounts of VIP ($100) / Front Row ($50) / GA ($10) tickets.
const USERS = [
  {
    firstName: 'John',
    lastName: 'Doe',
    email: 'john.doe@example.com',
    role: 'admin',
    walletBalance: 50_000,
  },
  {
    firstName: 'Prabhaw',
    lastName: 'Soti',
    email: 'prabhaw.soti@example.com',
    role: 'user',
    walletBalance: 20_000,
  },
  {
    firstName: 'Alice',
    lastName: 'Walker',
    email: 'alice.walker@example.com',
    role: 'user',
    walletBalance: 5_000,
  },
  {
    firstName: 'Bob',
    lastName: 'Miller',
    email: 'bob.miller@example.com',
    role: 'user',
    walletBalance: 1_000,
  },
  {
    firstName: 'Charlie',
    lastName: 'Ray',
    email: 'charlie.ray@example.com',
    role: 'user',
    walletBalance: 200,
  },
];

const CONCERTS = [
  { name: 'Neon Skyline Tour', start: new Date('2027-01-01'), currentActive: true },
  { name: 'Midnight Echoes Live', start: new Date('2027-02-01'), currentActive: true },
  { name: 'The Velvet Sessions', start: new Date('2027-03-01'), currentActive: true },
  { name: 'Analog Heart Tour', start: new Date('2027-04-01'), currentActive: true },
  { name: 'Golden Hour Live', start: new Date('2027-05-01'), currentActive: true },
  { name: 'Strangers & Saints Tour', start: new Date('2027-06-01'), currentActive: true },
  { name: 'Paper Planes Live', start: new Date('2027-07-01'), currentActive: true },
  { name: 'The Final Encore', start: new Date('2027-08-01'), currentActive: true },
  { name: 'Echoes of Tomorrow Live', start: new Date('2027-09-01'), currentActive: false },
  { name: 'Cosmic Drift Tour', start: new Date('2027-10-01'), currentActive: false },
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
 * Seed users, each linked to a role and carrying a wallet balance.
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
          walletBalance: user.walletBalance,
        },
        create: {
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          roleId: roleIds[user.role],
          active: true,
          walletBalance: user.walletBalance,
        },
      }),
    ),
  );
  return users;
};

/**
 * Seed concerts together with their 10 x 6 seat matrix. Each seat carries the
 * price tier of its row: row 1 is VIP, rows 2-4 are Front Row, the rest GA.
 *
 * The seat matrix is created with createMany + skipDuplicates so re-running the
 * seed does not violate the @@unique([concertId, row, col]) constraint.
 */
const seedConcertsAndSeats = async () => {
  for (const concert of CONCERTS) {
    const created = await prisma.concert.upsert({
      where: { name: concert.name },
      update: {
        start: concert.start,
        currentActive: concert.currentActive,
      },
      create: {
        name: concert.name,
        start: concert.start,
        currentActive: concert.currentActive,
      },
    });

    // Build the full 10 x 6 matrix (60 seats), tier by row.
    const seats = [];
    for (let row = 1; row <= ROWS; row++) {
      for (let col = 1; col <= COLS; col++) {
        seats.push({ concertId: created.id, row, col, tier: tierForRow(row) });
      }
    }

    const result = await prisma.seatArrangement.createMany({
      data: seats,
      skipDuplicates: true,
    });

    console.log(
      `🎤 ${concert.name}: ${ROWS}x${COLS} seat matrix (${result.count} seats created, ${seats.length - result.count} already existed)`,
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
    `👤 Users: ${users
      .map(
        u =>
          `${u.firstName} ${u.lastName} <${u.email}> ($${(u.walletBalance / 100).toFixed(2)} wallet)`,
      )
      .join(', ')}`,
  );
  console.log(`🔑 Password for all seeded users: ${DEFAULT_PASSWORD}`);

  await seedConcertsAndSeats();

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
