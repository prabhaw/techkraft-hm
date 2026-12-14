/**
 * Minimal consecutive-failure circuit breaker.
 *
 * Used to stop calling a dependency that is known to be down, so its failure
 * latency is not added to every request. After `failureThreshold` consecutive
 * failures the breaker opens for `cooldownMs`; callers use the fallback path
 * meanwhile. Once the cooldown passes, calls are attempted again — a success
 * closes the breaker, a failure re-opens it.
 *
 * Not a substitute for a distributed breaker: state is per process, which is
 * the right scope here because each instance should decide for itself whether
 * its own connection to the dependency is healthy.
 */
export class CircuitBreaker {
  private failures = 0;
  private openUntil = 0;

  constructor(
    private readonly failureThreshold: number,
    private readonly cooldownMs: number,
  ) {}

  /** True while calls should be skipped and the fallback used instead. */
  isOpen(now: number = Date.now()): boolean {
    return now < this.openUntil;
  }

  recordSuccess(): void {
    this.failures = 0;
  }

  recordFailure(now: number = Date.now()): void {
    this.failures += 1;

    if (this.failures >= this.failureThreshold) {
      this.openUntil = now + this.cooldownMs;
      this.failures = 0;
    }
  }
}
