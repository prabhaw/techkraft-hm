import { Router } from 'express';

import { PrismaService } from '../../../config/prisma.config.js';
import { registerRateLimiter } from '../../../middleware/security.middleware.js';
import { validateQuery, validateRequest } from '../../../middleware/validation.middleware.js';
import { UserController } from '../controllers/user.controller.js';
import { UserRepository } from '../repositories/user.repository.js';
import { emailQuerySchema, registerSchema } from '../schemas/user.schema.js';
import { UserService } from '../services/user.service.js';

/**
 * User routes
 *
 * Mounted in src/app.ts under `/v1/users`, so the full paths are:
 *   GET    /v1/users
 *   POST   /v1/users/register
 *   GET    /v1/users/profile?email=<email>
 *
 * There is no authentication — the user is identified by email.
 *
 * Middleware order matters — Express runs them left to right:
 *   1. `registerRateLimiter` throttles repeated attempts before any work is done.
 *   2. `validateRequest` / `validateQuery` reject malformed input with a 400
 *      before the controller (and therefore the database) is ever reached.
 *   The controller always runs last.
 */

// Dependency Injection — wired by hand, bottom up:
// PrismaService (singleton) -> Repository -> Service -> Controller.
const prismaService = PrismaService.getInstance();
const prisma = prismaService.client; // Get the PrismaClient instance
const userRepository = new UserRepository(prisma);
const userService = new UserService(userRepository);
const userController = new UserController(userService);

const router = Router();

/**
 * GET /v1/users
 * Liveness check for the user feature.
 */
router.get('/', userController.heartbeat);

/**
 * POST /v1/users/register
 * Creates a new user and returns the created profile.
 *
 * Body is validated against `registerSchema`, which requires `email` and
 * `firstName`.
 *
 * @returns 201 on success, 400 if the email already exists or validation fails.
 */
router.post(
  '/register',
  registerRateLimiter,
  validateRequest(registerSchema),
  userController.register,
);

/**
 * GET /v1/users/profile?email=<email>
 * Returns the profile of the user with the given email.
 *
 * @returns 200 with the user, 400 on a missing/invalid email, 404 if not found.
 */
router.get('/profile', validateQuery(emailQuerySchema), userController.getProfile);

export default router;
