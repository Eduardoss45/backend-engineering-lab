import type { CircuitBreakerOptions, CircuitBreakerState } from './circuit-breaker.types.js';
import { CircuitBreakerOpenError } from './errors/circuit-breaker-open.error.js';

export class CircuitBreaker {
  private readonly failureThreshold: number;
  private readonly resetTimeout: number;
  private readonly halfOpenMaxCalls: number;
  private readonly shouldCountFailure: (error: unknown) => boolean;
  private state: CircuitBreakerState = 'CLOSED';
  private failureCount = 0;
  private halfOpenCallsByGeneration = new Map<number, number>();
  private openedAt = 0;
  private generation = 0;

  constructor(options: CircuitBreakerOptions) {
    this.validateOptions(options);

    this.failureThreshold = options.failureThreshold;
    this.resetTimeout = options.resetTimeout;
    this.halfOpenMaxCalls = options.halfOpenMaxCalls;
    this.shouldCountFailure = options.shouldCountFailure ?? (() => true);
  }

  private evaluateFailure(error: unknown): boolean {
    try {
      return Boolean(this.shouldCountFailure(error));
    } catch {
      return true;
    }
  }

  private validatePositiveInteger(name: string, value: unknown): void {
    if (typeof value !== 'number') {
      throw new TypeError(`${name} must be a number`);
    }

    if (!Number.isInteger(value) || value <= 0) {
      throw new RangeError(`${name} must be a positive integer`);
    }
  }

  private validateOptions(options: CircuitBreakerOptions): void {
    if (!options || typeof options !== 'object') {
      throw new TypeError('CircuitBreakerOptions must be an object');
    }

    this.validatePositiveInteger('failureThreshold', options.failureThreshold);

    if (typeof options.resetTimeout !== 'number') {
      throw new TypeError('resetTimeout must be a number');
    }

    if (!Number.isFinite(options.resetTimeout) || options.resetTimeout < 0) {
      throw new RangeError('resetTimeout must be a non-negative finite number');
    }

    this.validatePositiveInteger('halfOpenMaxCalls', options.halfOpenMaxCalls);

    if (
      options.shouldCountFailure !== undefined &&
      typeof options.shouldCountFailure !== 'function'
    ) {
      throw new TypeError('shouldCountFailure must be a function');
    }
  }

  private open(): void {
    this.state = 'OPEN';
    this.openedAt = performance.now();
    this.generation++;
  }

  private releaseHalfOpenCall(generation: number): void {
    const remainingCalls = (this.halfOpenCallsByGeneration.get(generation) ?? 0) - 1;

    if (remainingCalls <= 0) {
      this.halfOpenCallsByGeneration.delete(generation);
    } else {
      this.halfOpenCallsByGeneration.set(generation, remainingCalls);
    }
  }

  private recordSuccess(generation: number): void {
    if (generation !== this.generation) {
      return;
    }

    this.failureCount = 0;
  }

  private recordFailure(error: unknown, generation: number): void {
    if (generation !== this.generation) {
      return;
    }

    if (!this.evaluateFailure(error)) {
      return;
    }

    this.failureCount++;

    if (this.failureCount >= this.failureThreshold) {
      this.open();
    }
  }

  async execute<T>(operation: () => Promise<T>): Promise<T> {
    if (typeof operation !== 'function') {
      throw new TypeError('operation must be a function returning a Promise');
    }

    if (this.state === 'CLOSED') {
      const currentGeneration = this.generation;

      try {
        const result = await operation();
        this.recordSuccess(currentGeneration);
        return result;
      } catch (error) {
        this.recordFailure(error, currentGeneration);
        throw error;
      }
    }

    if (this.state === 'OPEN') {
      const elapsed = performance.now() - this.openedAt;

      if (elapsed < this.resetTimeout) {
        throw new CircuitBreakerOpenError();
      }

      this.state = 'HALF_OPEN';
      this.generation++;
    }

    const currentGeneration = this.generation;
    const currentCalls = this.halfOpenCallsByGeneration.get(currentGeneration) ?? 0;

    if (currentCalls >= this.halfOpenMaxCalls) {
      throw new CircuitBreakerOpenError('Circuit breaker half-open call limit exceeded');
    }

    this.halfOpenCallsByGeneration.set(currentGeneration, currentCalls + 1);

    try {
      const result = await operation();

      if (currentGeneration === this.generation) {
        this.state = 'CLOSED';
        this.failureCount = 0;
        this.generation++;
      }

      return result;
    } catch (error) {
      if (currentGeneration === this.generation && this.evaluateFailure(error)) {
        this.open();
      }
      throw error;
    } finally {
      this.releaseHalfOpenCall(currentGeneration);
    }
  }

  getState(): CircuitBreakerState {
    return this.state;
  }
}
