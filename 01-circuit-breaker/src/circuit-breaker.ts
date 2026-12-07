import type { CircuitBreakerOptions, CircuitBreakerState } from './circuit-breaker.types.js';

export class CircuitBreaker {
  private readonly failureThreshold: number;
  private readonly resetTimeout: number;
  private readonly halfOpenMaxCalls: number;
  private readonly shouldCountFailure: (error: unknown) => boolean;
  private state: CircuitBreakerState = 'CLOSED';

  constructor(options: CircuitBreakerOptions) {
    this.validateOptions(options);

    this.failureThreshold = options.failureThreshold;
    this.resetTimeout = options.resetTimeout;
    this.halfOpenMaxCalls = options.halfOpenMaxCalls;
    this.shouldCountFailure = options.shouldCountFailure ?? (() => true);
  }

  private validateOptions(options: CircuitBreakerOptions): void {
    if (!options) {
      throw new Error('CircuitBreakerOptions is required');
    }
    if (options.failureThreshold <= 0 || !Number.isInteger(options.failureThreshold)) {
      throw new Error('failureThreshold must be a positive integer');
    }
    if (!Number.isFinite(options.resetTimeout) || options.resetTimeout < 0) {
      throw new Error('resetTimeout must be a non-negative finite number');
    }
    if (options.halfOpenMaxCalls <= 0 || !Number.isInteger(options.halfOpenMaxCalls)) {
      throw new Error('halfOpenMaxCalls must be a positive integer');
    }
    if (
      options.shouldCountFailure !== undefined &&
      typeof options.shouldCountFailure !== 'function'
    ) {
      throw new TypeError('shouldCountFailure must be a function');
    }
  }

  execute<T>(operation: () => Promise<T>): Promise<T> {
    if (typeof operation !== 'function') {
      throw new TypeError('operation must be a function returning a Promise');
    }
    throw new Error('Not implemented');
  }

  getState(): CircuitBreakerState {
    return this.state;
  }
}
