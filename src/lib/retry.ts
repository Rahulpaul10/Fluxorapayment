/**
 * Retry for idempotent READS only (balances, fee quotes, nonce lookups). Never used around a signature or a broadcast:
 * a transaction is submitted once, and a failure there is shown to the person, not retried silently.
 */
export class HttpStatusError extends Error {
  readonly status: number
  constructor(service: string, status: number) {
    super(`${service} answered HTTP ${status}`)
    this.status = status
  }
}

/** Rate limits, server errors, dropped connections and timeouts are worth another try; a 4xx answer is not. */
export function isTransient(e: unknown): boolean {
  if (e instanceof HttpStatusError) return e.status === 429 || e.status >= 500
  const m = e instanceof Error ? `${e.name} ${e.message}` : String(e)
  return /failed to fetch|networkerror|network request failed|load failed|econnreset|etimedout|timeout|timed out|socket|aborted|fetch failed|unavailable/i.test(m)
}

export interface RetryOptions {
  attempts?: number
  baseDelayMs?: number
  sleep?: (ms: number) => Promise<void>
}

export async function withRetry<T>(fn: () => Promise<T>, { attempts = 3, baseDelayMs = 400, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }: RetryOptions = {}): Promise<T> {
  let last: unknown
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn()
    } catch (e) {
      last = e
      if (!isTransient(e) || i === attempts - 1) throw e
      await sleep(baseDelayMs * 2 ** i)
    }
  }
  throw last
}
