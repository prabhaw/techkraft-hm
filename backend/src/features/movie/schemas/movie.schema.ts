import { z } from 'zod';

// Create schema — name is required, `currentActive` defaults to true so a
// freshly created movie is bookable unless told otherwise.
export const createMovieSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, { message: 'Movie name must be at least 2 characters long' })
    .nonempty({ message: 'Movie name is required' }),
  // JSON bodies carry dates as strings; coerce accepts ISO date strings.
  start: z.coerce.date({ message: 'Start must be a valid date' }).optional(),
  currentActive: z.boolean({ message: 'currentActive must be a boolean' }).default(true),
});

// Update schema — every field is optional, but at least one must be supplied
// so an empty PATCH body is rejected instead of silently doing nothing.
export const updateMovieSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, { message: 'Movie name must be at least 2 characters long' })
      .nonempty({ message: 'Movie name is required' })
      .optional(),
    start: z.coerce.date({ message: 'Start must be a valid date' }).optional(),
    currentActive: z.boolean({ message: 'currentActive must be a boolean' }).optional(),
  })
  .refine(data => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update',
  });

// Seats query schema — `date` is optional. Without it the seats are only
// listed; with it each seat also reports whether it is booked for that showtime.
export const listMovieSeatsQuerySchema = z.object({
  date: z.coerce.date({ message: 'date must be a valid date' }).optional(),
});
