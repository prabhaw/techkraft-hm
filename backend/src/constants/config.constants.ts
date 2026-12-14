export const RATE_LIMIT = {
  GLOBAL_WINDOW_MS: 15 * 60 * 1000, // 15 minutes
  GLOBAL_MAX: 100,
  REGISTER_WINDOW_MS: 15 * 60 * 1000, // 15 minutes
  REGISTER_MAX: 10,
};

export const BCRYPT_SALT_ROUNDS = 10;

// Seat matrix generated for every concert: 10 rows x 6 columns (60 seats).
export const SEAT_MATRIX = {
  ROWS: 10,
  COLS: 6,
} as const;

// ---------------------------------------------------------------------------
// Ticket catalog — tiers, prices and the seat rows they cover.
//
// Prices are integer USD cents so money never goes through floating point:
//   VIP = $100.00, Front Row = $50.00, GA = $10.00.
// Row 1 is VIP, rows 2-4 are Front Row, every row behind is General Admission.
// ---------------------------------------------------------------------------
export const TICKET_TIERS = {
  VIP: {
    label: 'VIP',
    priceCents: 10_000,
    // [firstRow, lastRow], inclusive and 1-based.
    rows: { from: 1, to: 1 },
  },
  FRONT_ROW: {
    label: 'Front Row',
    priceCents: 5_000,
    rows: { from: 2, to: 4 },
  },
  GA: {
    label: 'GA',
    priceCents: 1_000,
    rows: { from: 5, to: SEAT_MATRIX.ROWS },
  },
} as const;

export type TicketTierName = keyof typeof TICKET_TIERS;

/** Tier of a seat by its 1-based row (row 1 VIP, rows 2-4 Front Row, rest GA). */
export const tierForRow = (row: number): TicketTierName => {
  if (row <= TICKET_TIERS.VIP.rows.to) {
    return 'VIP';
  }
  if (row <= TICKET_TIERS.FRONT_ROW.rows.to) {
    return 'FRONT_ROW';
  }
  return 'GA';
};

// A concert has one show per day and it always starts at 8 PM. Only the date is
// chosen — the time is fixed, so no request ever carries a time of day.
export const SHOWTIME_HOUR = 20;

// How long a seat selected in the UI stays held for the user that picked it.
// The hold is a Redis key with a TTL: it disappears on its own, is released on
// booking or cancel, and other users see the seat as unavailable meanwhile.
export const SEAT_HOLD = {
  TTL_SECONDS: 120,
} as const;

// Ticket booking concurrency controls (see TicketService).
//
// The waiting budgets are deliberately small: a booking request has a p95
// target of 500 ms end to end, so a contended request gives up quickly and
// lets the client retry rather than holding the connection open.
export const TICKET_BOOKING = {
  // Most seats a single booking request may reserve at once.
  MAX_SEATS_PER_BOOKING: 10,
  // How long a seat lock is held while a booking is in flight. Correctness
  // does not depend on it — the unique constraint on (seatId, date) does — so
  // it only has to cover a normal booking, and a crashed request frees its
  // seat after this long instead of blocking it for seconds.
  LOCK_TTL_SECONDS: 2,
  // How long a competing request waits for a seat lock before giving up.
  LOCK_WAIT_MS: 150,
  // First delay between lock / claim attempts while waiting; it doubles per
  // attempt (with jitter) up to LOCK_POLL_MAX_MS, so many waiters on one
  // showtime do not turn into a Redis polling storm.
  LOCK_POLL_MS: 10,
  LOCK_POLL_MAX_MS: 40,
  // How long a duplicate request waits for the first request with the same
  // Idempotency-Key to finish before answering 409.
  CLAIM_WAIT_MS: 200,
  // How long a completed idempotency record is kept.
  IDEMPOTENCY_TTL_SECONDS: 24 * 60 * 60,
  // How long an in-progress idempotency claim is kept. If the owning request
  // dies mid-booking, the claim expires instead of blocking the key forever.
  IDEMPOTENCY_CLAIM_TTL_SECONDS: 30,
  // Redis is an optimisation, not a dependency: a command that takes longer
  // than this is treated as unavailable and the booking continues unlocked.
  REDIS_COMMAND_TIMEOUT_MS: 250,
  // Consecutive Redis failures before the breaker opens and Redis is skipped
  // entirely for the cooldown, so an outage does not add its failure latency
  // to every single booking.
  REDIS_FAILURE_THRESHOLD: 3,
  REDIS_FAILURE_COOLDOWN_MS: 5_000,
} as const;

// Lifecycle of an idempotency record.
export const IDEMPOTENCY_STATUS = {
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
} as const;
