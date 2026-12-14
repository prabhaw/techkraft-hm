import { describe, expect, it } from 'vitest';

import { CircuitBreaker } from '../circuit-breaker.js';

describe('CircuitBreaker', () => {
  it('stays closed until the failure threshold is reached', () => {
    const breaker = new CircuitBreaker(3, 1000);

    breaker.recordFailure(0);
    breaker.recordFailure(0);
    expect(breaker.isOpen(0)).toBe(false);

    breaker.recordFailure(0);
    expect(breaker.isOpen(0)).toBe(true);
  });

  it('closes again after the cooldown', () => {
    const breaker = new CircuitBreaker(1, 1000);

    breaker.recordFailure(0);
    expect(breaker.isOpen(999)).toBe(true);
    expect(breaker.isOpen(1000)).toBe(false);
  });

  it('resets the failure count on a success', () => {
    const breaker = new CircuitBreaker(3, 1000);

    breaker.recordFailure(0);
    breaker.recordFailure(0);
    breaker.recordSuccess();
    breaker.recordFailure(0);

    expect(breaker.isOpen(0)).toBe(false);
  });

  it('re-opens when the trial call after the cooldown fails', () => {
    const breaker = new CircuitBreaker(2, 1000);

    breaker.recordFailure(0);
    breaker.recordFailure(0);
    expect(breaker.isOpen(500)).toBe(true);

    // Cooldown passed: the call is attempted again and fails.
    expect(breaker.isOpen(1000)).toBe(false);
    breaker.recordFailure(1000);
    breaker.recordFailure(1000);
    expect(breaker.isOpen(1000)).toBe(true);
  });
});
