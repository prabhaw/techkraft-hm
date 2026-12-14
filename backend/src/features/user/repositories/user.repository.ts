import { PrismaClient } from '../../../generated/prisma/client.js';

export class UserRepository {
  private prisma: PrismaClient;

  constructor(prismaClient: PrismaClient) {
    this.prisma = prismaClient;
  }

  async findUserByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        // Prepaid balance in USD cents — the booking flow charges it.
        walletBalance: true,
      },
    });
  }

  async createUser(data: { email: string; firstName: string }) {
    return this.prisma.user.create({
      data,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        walletBalance: true,
      },
    });
  }
}
