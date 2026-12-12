import { afterEach, describe, expect, it, vi } from 'vitest';
import { withRetry } from './retry';

describe('withRetry', () => {
  afterEach(() => vi.useRealTimers());

  it('retries server errors with backoff, then succeeds', async () => {
    vi.useFakeTimers();
    const task = vi.fn().mockRejectedValueOnce({ status: 503 }).mockResolvedValueOnce('ok');
    const result = withRetry(task);
    await vi.advanceTimersByTimeAsync(250);
    await expect(result).resolves.toBe('ok');
    expect(task).toHaveBeenCalledTimes(2);
  });

  it('gives up straight away on client errors', async () => {
    const task = vi.fn().mockRejectedValue({ status: 400 });
    await expect(withRetry(task)).rejects.toEqual({ status: 400 });
    expect(task).toHaveBeenCalledOnce();
  });
});
