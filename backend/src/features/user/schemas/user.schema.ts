import { z } from 'zod';

// Register schema
export const registerSchema = z.object({
  email: z
    .string()
    .email({ message: 'Invalid email format' })
    .nonempty({ message: 'Email is required' }),
  firstName: z
    .string()
    .min(2, { message: 'First name must be at least 2 characters long' })
    .nonempty({ message: 'First name is required' }),
});

// Query schema for endpoints that identify the user by email.
export const emailQuerySchema = z.object({
  email: z
    .string()
    .email({ message: 'Invalid email format' })
    .nonempty({ message: 'Email is required' }),
});
