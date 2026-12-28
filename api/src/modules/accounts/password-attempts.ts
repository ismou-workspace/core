import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';

/** Wrong passwords one account may see in `PASSWORD_ATTEMPT_WINDOW_MS` before it waits. */
export const PASSWORD_ATTEMPT_LIMIT = 10;
export const PASSWORD_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
/** Past this many keys, those whose attempts are all old are forgotten. */
const SWEEP_SIZE = 1000;

export class TooManyAttemptsError extends HTTPException {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super(429, { message: 'Too many attempts. Try again in a few minutes.' });
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** Tells a refused client how long to wait. Above the routes that check passwords. */
export const retryAfterHeader = createMiddleware(async (context, next) => {
  await next();
  if (context.error instanceof TooManyAttemptsError) {
    context.res.headers.set('retry-after', String(context.error.retryAfterSeconds));
  }
});

/**
 * Counts the password checks that failed, in memory: what stands between a guesser and a
 * password. Keys are the caller's (an email, an account).
 */
export function createPasswordAttempts() {
  /** The times of the attempts not yet proven right, the oldest first. */
  const attempts = new Map<string, number[]>();

  const recent = (times: number[], now: number) =>
    times.filter((time) => now - time < PASSWORD_ATTEMPT_WINDOW_MS);

  function sweep(now: number) {
    for (const [key, times] of attempts) {
      if (!recent(times, now).length) attempts.delete(key);
    }
  }

  return {
    /**
     * Counts a check before it is made, so that checks running together can't pass the limit:
     * throws a `TooManyAttemptsError` past it. `succeeded` forgets them.
     */
    begin(key: string) {
      const now = Date.now();
      if (attempts.size >= SWEEP_SIZE) sweep(now);
      const times = recent(attempts.get(key) ?? [], now);
      const [oldest = now] = times;
      if (times.length >= PASSWORD_ATTEMPT_LIMIT) {
        throw new TooManyAttemptsError(
          Math.ceil((oldest + PASSWORD_ATTEMPT_WINDOW_MS - now) / 1000),
        );
      }
      attempts.set(key, [...times, now]);
    },

    succeeded(key: string) {
      attempts.delete(key);
    },
  };
}

export type PasswordAttempts = ReturnType<typeof createPasswordAttempts>;
