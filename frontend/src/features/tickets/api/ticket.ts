import type { Ticket } from '@/shared/api/types.gen';

/**
 * The spec lets a ticket response carry an empty object instead of a ticket,
 * so a payload only counts as a ticket when it has an id.
 */
export const isTicket = (value: unknown): value is Ticket =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Ticket).id === 'string';
