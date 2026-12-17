import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSlowLoading } from './use-slow-loading';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('useSlowLoading', () => {
  it('só vira true depois de 10 s em loading', () => {
    const { result } = renderHook(({ l }) => useSlowLoading(l), { initialProps: { l: true } });
    expect(result.current).toBe(false);
    act(() => { vi.advanceTimersByTime(9_999); });
    expect(result.current).toBe(false);
    act(() => { vi.advanceTimersByTime(1); });
    expect(result.current).toBe(true);
  });
  it('volta a false quando a carga termina', () => {
    const { result, rerender } = renderHook(({ l }) => useSlowLoading(l), { initialProps: { l: true } });
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(result.current).toBe(true);
    rerender({ l: false });
    expect(result.current).toBe(false);
  });
  it('sem loading, nunca vira true', () => {
    const { result } = renderHook(() => useSlowLoading(false));
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(result.current).toBe(false);
  });
});
