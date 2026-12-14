/** Ticket catalogue shown across the UI — matches the API's tiers. */
export const TICKET_TIERS = [
  { tier: 'VIP' as const, label: 'VIP', priceCents: 10_000 },
  { tier: 'FRONT_ROW' as const, label: 'Front Row', priceCents: 5_000 },
  { tier: 'GA' as const, label: 'GA', priceCents: 1_000 },
];
