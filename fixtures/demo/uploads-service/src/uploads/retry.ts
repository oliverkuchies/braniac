export type RetryPolicy = {
  attempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
  retryOn: (error: unknown) => boolean;
};

export const DEFAULT_POLICY = {
  attempts: 4,
  baseDelayMs: 250,
  maxDelayMs: 4_000,
  retryOn: (error) => error instanceof TypeError || isServerError(error),
} satisfies RetryPolicy;

function isServerError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'status' in error && Number(error.status) >= 500;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function withRetry<T>(task: () => Promise<T>, policy: RetryPolicy = DEFAULT_POLICY): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < policy.attempts; attempt++) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
      if (!policy.retryOn(error) || attempt === policy.attempts - 1) {
        break;
      }
      await sleep(Math.min(policy.maxDelayMs, policy.baseDelayMs * 2 ** attempt));
    }
  }
  throw lastError;
}
