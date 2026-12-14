import { z } from 'zod';

/**
 * The API has no passwords or tokens: an email is the whole identity. Every
 * form that acts as a user asks for one and validates it the same way.
 */
export const emailSchema = z
  .string()
  .trim()
  .min(1, 'Email is required')
  .email('Enter a valid email');
