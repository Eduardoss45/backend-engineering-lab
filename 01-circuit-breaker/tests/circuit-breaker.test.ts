import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { CircuitBreaker } from '../src/circuit-breaker.js';
import type { CircuitBreakerOptions } from '../src/circuit-breaker.types.js';
import { CircuitBreakerOpenError } from '../src/errors/circuit-breaker-open.error.js';

describe('CircuitBreaker', () => {
  const defaultOptions = {
    failureThreshold: 3,
    resetTimeout: 1000,
    halfOpenMaxCalls: 2,
  };

  function createDeferred<T>() {
    let resolve!: (value: T | PromiseLike<T>) => void;
    let reject!: (reason?: unknown) => void;

    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });

    return { promise, resolve, reject };
  }

  async function createOpenBreaker(overrides: Partial<CircuitBreakerOptions> = {}) {
    const options = { ...defaultOptions, ...overrides };
    const breaker = new CircuitBreaker(options);

    for (let i = 0; i < options.failureThreshold; i++) {
      await breaker.execute(() => Promise.reject(new Error('open-circuit'))).catch(() => {});
    }

    expect(breaker.getState()).toBe('OPEN');

    return breaker;
  }

  function useFakeClock(initial = 1000) {
    const clock = { now: initial };

    beforeEach(() => {
      clock.now = initial;
      vi.spyOn(performance, 'now').mockImplementation(() => clock.now);
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    return clock;
  }

  describe('constructor', () => {
    it('should create an instance in CLOSED state with valid options', () => {
      const breaker = new CircuitBreaker(defaultOptions);

      expect(breaker.getState()).toBe('CLOSED');
    });

    it.each([undefined, null, 'invalid', 123])(
      'throws TypeError when options is %s',
      invalidOptions => {
        expect(() => new CircuitBreaker(invalidOptions as never)).toThrow(TypeError);
      }
    );

    it.each([0, -1, -5, 1.5, 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
      'throws RangeError when failureThreshold is %s',
      failureThreshold => {
        expect(() => new CircuitBreaker({ ...defaultOptions, failureThreshold })).toThrow(
          RangeError
        );
      }
    );

    it.each([0, -1, -5, 1.5, 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
      'throws RangeError when halfOpenMaxCalls is %s',
      halfOpenMaxCalls => {
        expect(() => new CircuitBreaker({ ...defaultOptions, halfOpenMaxCalls })).toThrow(
          RangeError
        );
      }
    );

    it.each(['2', null, undefined, {}])(
      'throws TypeError when halfOpenMaxCalls is %s',
      halfOpenMaxCalls => {
        expect(
          () =>
            new CircuitBreaker({ ...defaultOptions, halfOpenMaxCalls: halfOpenMaxCalls as never })
        ).toThrow(TypeError);
      }
    );

    it.each([-1, -100, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
      'throws RangeError when resetTimeout is %s',
      resetTimeout => {
        expect(() => new CircuitBreaker({ ...defaultOptions, resetTimeout })).toThrow(RangeError);
      }
    );

    it.each(['1000', null, undefined, {}])(
      'throws TypeError when resetTimeout is %s',
      resetTimeout => {
        expect(
          () => new CircuitBreaker({ ...defaultOptions, resetTimeout: resetTimeout as never })
        ).toThrow(TypeError);
      }
    );

    it('accepts resetTimeout equal to 0', () => {
      const breaker = new CircuitBreaker({ ...defaultOptions, resetTimeout: 0 });

      expect(breaker.getState()).toBe('CLOSED');
    });

    it.each(['not-a-function', 123, null, {}])(
      'throws TypeError when shouldCountFailure is %s',
      shouldCountFailure => {
        expect(
          () =>
            new CircuitBreaker({
              ...defaultOptions,
              shouldCountFailure: shouldCountFailure as never,
            })
        ).toThrow(TypeError);
      }
    );

    it('counts all failures by default when shouldCountFailure is omitted', async () => {
      const breaker = new CircuitBreaker({ ...defaultOptions, failureThreshold: 1 });
      const error = new Error('operation failed');

      await expect(breaker.execute(() => Promise.reject(error))).rejects.toThrow(
        'operation failed'
      );

      expect(breaker.getState()).toBe('OPEN');
    });
  });

  describe('CLOSED', () => {
    it('throws TypeError when operation is not a function', async () => {
      const breaker = new CircuitBreaker(defaultOptions);

      await expect(breaker.execute(null as never)).rejects.toThrow(TypeError);
    });

    it('returns the operation result and remains CLOSED on success', async () => {
      const breaker = new CircuitBreaker(defaultOptions);
      const operation = vi.fn().mockResolvedValue('ok');

      const result = await breaker.execute(operation);

      expect(result).toBe('ok');
      expect(operation).toHaveBeenCalledTimes(1);
      expect(breaker.getState()).toBe('CLOSED');
    });

    it('propagates the original error when operation rejects', async () => {
      const breaker = new CircuitBreaker(defaultOptions);
      const originalError = new Error('database connection failed');
      const operation = vi.fn().mockRejectedValue(originalError);

      await expect(breaker.execute(operation)).rejects.toBe(originalError);
    });

    it('remains CLOSED when countable failures are below failureThreshold', async () => {
      const breaker = new CircuitBreaker(defaultOptions);
      const error = new Error('transient error');
      const operation = vi.fn().mockRejectedValue(error);

      await expect(breaker.execute(operation)).rejects.toBe(error);
      await expect(breaker.execute(operation)).rejects.toBe(error);

      expect(breaker.getState()).toBe('CLOSED');
    });

    it('does not open when failures are ignored by shouldCountFailure', async () => {
      const ignoredError = new Error('validation error');
      const breaker = new CircuitBreaker({
        ...defaultOptions,
        failureThreshold: 2,
        shouldCountFailure: error => error !== ignoredError,
      });
      const operation = vi.fn().mockRejectedValue(ignoredError);

      await expect(breaker.execute(operation)).rejects.toBe(ignoredError);
      await expect(breaker.execute(operation)).rejects.toBe(ignoredError);
      await expect(breaker.execute(operation)).rejects.toBe(ignoredError);

      expect(breaker.getState()).toBe('CLOSED');
    });

    it('propagates the original error and counts failure when shouldCountFailure throws', async () => {
      const breaker = new CircuitBreaker({
        ...defaultOptions,
        failureThreshold: 1,
        shouldCountFailure: () => {
          throw new Error('predicate bug');
        },
      });
      const originalError = new Error('service unavailable');

      await expect(breaker.execute(() => Promise.reject(originalError))).rejects.toBe(
        originalError
      );

      expect(breaker.getState()).toBe('OPEN');
    });

    it('resets consecutive failure count after a successful execution', async () => {
      const breaker = new CircuitBreaker(defaultOptions);
      const error = new Error('transient failure');

      await expect(breaker.execute(() => Promise.reject(error))).rejects.toBe(error);
      await expect(breaker.execute(() => Promise.reject(error))).rejects.toBe(error);
      await expect(breaker.execute(() => Promise.resolve('recovered'))).resolves.toBe('recovered');
      await expect(breaker.execute(() => Promise.reject(error))).rejects.toBe(error);
      await expect(breaker.execute(() => Promise.reject(error))).rejects.toBe(error);

      expect(breaker.getState()).toBe('CLOSED');
    });

    it('transitions to OPEN when consecutive failures reach failureThreshold', async () => {
      const breaker = new CircuitBreaker(defaultOptions);
      const error = new Error('fatal failure');

      await expect(breaker.execute(() => Promise.reject(error))).rejects.toBe(error);
      expect(breaker.getState()).toBe('CLOSED');

      await expect(breaker.execute(() => Promise.reject(error))).rejects.toBe(error);
      expect(breaker.getState()).toBe('CLOSED');

      await expect(breaker.execute(() => Promise.reject(error))).rejects.toBe(error);
      expect(breaker.getState()).toBe('OPEN');
    });

    it('does not let a late operation from a previous generation alter OPEN state', async () => {
      const breaker = new CircuitBreaker({ ...defaultOptions, failureThreshold: 1 });

      const slowOp = createDeferred<string>();
      const fastOp = createDeferred<string>();
      const failureError = new Error('fail');

      const slowCall = breaker.execute(() => slowOp.promise);
      const fastCall = breaker.execute(() => fastOp.promise);

      fastOp.reject(failureError);
      await expect(fastCall).rejects.toBe(failureError);
      expect(breaker.getState()).toBe('OPEN');

      slowOp.resolve('ok');
      await expect(slowCall).resolves.toBe('ok');
      expect(breaker.getState()).toBe('OPEN');
    });

    it('does not let a late failing operation from a previous generation alter OPEN state', async () => {
      const breaker = new CircuitBreaker({ ...defaultOptions, failureThreshold: 1 });
      const slowOp = createDeferred<string>();
      const fastOp = createDeferred<string>();

      const fastError = new Error('fast failure');
      const slowError = new Error('slow failure');

      const slowCall = breaker.execute(() => slowOp.promise);
      const fastCall = breaker.execute(() => fastOp.promise);

      fastOp.reject(fastError);
      await expect(fastCall).rejects.toBe(fastError);
      expect(breaker.getState()).toBe('OPEN');

      slowOp.reject(slowError);
      await expect(slowCall).rejects.toBe(slowError);
      expect(breaker.getState()).toBe('OPEN');
    });
  });

  describe('OPEN', () => {
    const clock = useFakeClock();

    it('rejects with CircuitBreakerOpenError before resetTimeout expires', async () => {
      const breaker = await createOpenBreaker({ failureThreshold: 1 });

      clock.now += 999;

      await expect(breaker.execute(() => Promise.resolve('ok'))).rejects.toBeInstanceOf(
        CircuitBreakerOpenError
      );
    });

    it('does not execute the operation when circuit is OPEN', async () => {
      const breaker = await createOpenBreaker({ failureThreshold: 1 });

      const blockedOperation = vi.fn().mockResolvedValue('should-not-run');

      await expect(breaker.execute(blockedOperation)).rejects.toBeInstanceOf(
        CircuitBreakerOpenError
      );

      expect(blockedOperation).not.toHaveBeenCalled();
    });

    it('transitions to HALF_OPEN on next execute after resetTimeout expires', async () => {
      const breaker = await createOpenBreaker({ failureThreshold: 1 });
      const probe = createDeferred<string>();

      clock.now += 1000;

      expect(breaker.getState()).toBe('OPEN');

      const probeCall = breaker.execute(() => probe.promise);

      expect(breaker.getState()).toBe('HALF_OPEN');

      probe.resolve('done');
      await probeCall;
    });

    it('allows immediate transition to HALF_OPEN when resetTimeout is 0', async () => {
      const breaker = await createOpenBreaker({ failureThreshold: 1, resetTimeout: 0 });

      const probe = createDeferred<string>();
      const probeCall = breaker.execute(() => probe.promise);

      expect(breaker.getState()).toBe('HALF_OPEN');

      probe.resolve('ok');

      await probeCall;
    });

    it('performs a single transition and enforces halfOpenMaxCalls on concurrent calls after resetTimeout', async () => {
      const breaker = await createOpenBreaker({ failureThreshold: 1 });

      clock.now += 1000;

      const probe1 = createDeferred<string>();
      const probe2 = createDeferred<string>();

      const call1 = breaker.execute(() => probe1.promise);
      const call2 = breaker.execute(() => probe2.promise);

      const rejectedOperation = vi.fn();

      await expect(breaker.execute(rejectedOperation)).rejects.toBeInstanceOf(
        CircuitBreakerOpenError
      );

      expect(rejectedOperation).not.toHaveBeenCalled();

      probe1.resolve('ok1');
      probe2.resolve('ok2');

      await Promise.all([call1, call2]);
    });

    it('restarts the recovery timeout when reopened from HALF_OPEN', async () => {
      const breaker = await createOpenBreaker({ failureThreshold: 1 });

      clock.now += 1000;

      await expect(
        breaker.execute(() => Promise.reject(new Error('probe failed')))
      ).rejects.toThrow('probe failed');

      expect(breaker.getState()).toBe('OPEN');

      clock.now += 999;

      await expect(breaker.execute(() => Promise.resolve('too-early'))).rejects.toBeInstanceOf(
        CircuitBreakerOpenError
      );

      clock.now += 1;

      const nextProbe = createDeferred<string>();
      const nextCall = breaker.execute(() => nextProbe.promise);

      expect(breaker.getState()).toBe('HALF_OPEN');
      nextProbe.resolve('recovered');
      await nextCall;
    });
  });

  describe('HALF_OPEN', () => {
    const clock = useFakeClock();

    it('transitions to CLOSED and resets failure count when a probe succeeds', async () => {
      const breaker = await createOpenBreaker({ failureThreshold: 2 });

      clock.now += 1000;

      await expect(breaker.execute(() => Promise.resolve('recovered'))).resolves.toBe('recovered');
      expect(breaker.getState()).toBe('CLOSED');

      await expect(
        breaker.execute(() => Promise.reject(new Error('single failure')))
      ).rejects.toThrow('single failure');

      expect(breaker.getState()).toBe('CLOSED');
    });

    it('reopens the circuit and resets openedAt when a probe fails with a countable error', async () => {
      const breaker = await createOpenBreaker({ failureThreshold: 2 });

      clock.now += 1000;

      const probeError = new Error('probe failed');

      await expect(breaker.execute(() => Promise.reject(probeError))).rejects.toBe(probeError);

      expect(breaker.getState()).toBe('OPEN');

      clock.now += 999;

      await expect(breaker.execute(() => Promise.resolve('too-early'))).rejects.toBeInstanceOf(
        CircuitBreakerOpenError
      );

      clock.now += 1;

      const nextProbe = createDeferred<string>();

      const nextCall = breaker.execute(() => nextProbe.promise);

      expect(breaker.getState()).toBe('HALF_OPEN');

      nextProbe.resolve('ok');
      await nextCall;
    });

    it('remains HALF_OPEN and propagates original error when a probe fails with a non-countable error', async () => {
      const ignoredError = new Error('ignored business error');
      const breaker = await createOpenBreaker({
        failureThreshold: 1,
        shouldCountFailure: error => error !== ignoredError,
      });

      clock.now += 1000;

      await expect(breaker.execute(() => Promise.reject(ignoredError))).rejects.toBe(ignoredError);

      expect(breaker.getState()).toBe('HALF_OPEN');
    });

    it('releases probe slot when a probe fails with a non-countable error', async () => {
      const ignoredError = new Error('ignored error');
      const breaker = await createOpenBreaker({
        failureThreshold: 1,
        halfOpenMaxCalls: 1,
        shouldCountFailure: error => error !== ignoredError,
      });
      const firstProbe = createDeferred<string>();
      const secondProbe = createDeferred<string>();

      clock.now += 1000;

      const firstCall = breaker.execute(() => firstProbe.promise);
      firstProbe.reject(ignoredError);
      await expect(firstCall).rejects.toBe(ignoredError);

      const secondCall = breaker.execute(() => secondProbe.promise);
      secondProbe.resolve('recovered');
      await expect(secondCall).resolves.toBe('recovered');

      expect(breaker.getState()).toBe('CLOSED');
    });

    it('rejects calls exceeding halfOpenMaxCalls without executing the operation', async () => {
      const breaker = await createOpenBreaker({ failureThreshold: 1 });
      const probe1 = createDeferred<string>();
      const probe2 = createDeferred<string>();

      clock.now += 1000;

      const call1 = breaker.execute(() => probe1.promise);
      const call2 = breaker.execute(() => probe2.promise);

      const excessOperation = vi.fn().mockResolvedValue('never');

      await expect(breaker.execute(excessOperation)).rejects.toBeInstanceOf(
        CircuitBreakerOpenError
      );
      expect(excessOperation).not.toHaveBeenCalled();

      probe1.resolve('recovered');
      probe2.resolve('recovered');

      await Promise.all([call1, call2]);
    });

    it('does not let a late probe from a previous generation reopen a CLOSED circuit', async () => {
      const breaker = await createOpenBreaker({ failureThreshold: 1 });

      const fastProbe = createDeferred<string>();
      const slowProbe = createDeferred<string>();
      const lateError = new Error('late probe failure');

      clock.now += 1000;

      const fastCall = breaker.execute(() => fastProbe.promise);
      const slowCall = breaker.execute(() => slowProbe.promise);

      fastProbe.resolve('ok');
      await expect(fastCall).resolves.toBe('ok');
      expect(breaker.getState()).toBe('CLOSED');

      slowProbe.reject(lateError);
      await expect(slowCall).rejects.toBe(lateError);
      expect(breaker.getState()).toBe('CLOSED');
    });

    it('does not let a late successful probe from a previous generation close a reopened OPEN circuit', async () => {
      const breaker = await createOpenBreaker({ failureThreshold: 1 });

      const probeError = new Error('fast probe failed');

      const fastProbe = createDeferred<string>();
      const slowProbe = createDeferred<string>();

      clock.now += 1000;

      const fastCall = breaker.execute(() => fastProbe.promise);
      const slowCall = breaker.execute(() => slowProbe.promise);

      fastProbe.reject(probeError);
      await expect(fastCall).rejects.toBe(probeError);
      expect(breaker.getState()).toBe('OPEN');

      slowProbe.resolve('late success');
      await expect(slowCall).resolves.toBe('late success');
      expect(breaker.getState()).toBe('OPEN');
    });

    it('does not reset openedAt when a second concurrent probe fails after circuit already reopened', async () => {
      const breaker = await createOpenBreaker({ failureThreshold: 1 });

      const firstError = new Error('first error');
      const secondError = new Error('second error');

      const firstProbe = createDeferred<string>();
      const secondProbe = createDeferred<string>();

      clock.now += 1000;

      const firstCall = breaker.execute(() => firstProbe.promise);
      const secondCall = breaker.execute(() => secondProbe.promise);

      firstProbe.reject(firstError);
      await expect(firstCall).rejects.toBe(firstError);

      clock.now += 500;

      secondProbe.reject(secondError);
      await expect(secondCall).rejects.toBe(secondError);

      clock.now += 500;

      const nextProbe = createDeferred<string>();
      const nextCall = breaker.execute(() => nextProbe.promise);

      expect(breaker.getState()).toBe('HALF_OPEN');

      nextProbe.resolve('ok');
      await nextCall;
    });

    it('does not leak or corrupt probe slots across different HALF_OPEN generations', async () => {
      const breaker = await createOpenBreaker({ failureThreshold: 1 });

      const gen1Fast = createDeferred<string>();
      const gen1Slow = createDeferred<string>();
      const gen2Probe1 = createDeferred<string>();
      const gen2Probe2 = createDeferred<string>();
      const extraOp = vi.fn();

      clock.now += 1000;

      const gen1FastCall = breaker.execute(() => gen1Fast.promise);
      const gen1SlowCall = breaker.execute(() => gen1Slow.promise);

      gen1Fast.resolve('ok');
      await gen1FastCall;

      await breaker.execute(() => Promise.reject(new Error('reopen-circuit'))).catch(() => {});
      expect(breaker.getState()).toBe('OPEN');

      clock.now += 1000;

      const gen2Call1 = breaker.execute(() => gen2Probe1.promise);
      const gen2Call2 = breaker.execute(() => gen2Probe2.promise);

      gen1Slow.resolve('late');
      await gen1SlowCall;

      await expect(breaker.execute(extraOp)).rejects.toBeInstanceOf(CircuitBreakerOpenError);

      expect(extraOp).not.toHaveBeenCalled();

      gen2Probe1.resolve('ok');
      gen2Probe2.resolve('ok');

      await Promise.all([gen2Call1, gen2Call2]);
    });
  });
});
