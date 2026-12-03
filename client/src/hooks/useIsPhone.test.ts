import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useIsPhone } from './useIsPhone';

const original = window.matchMedia;
afterEach(() => { window.matchMedia = original; });

describe('useIsPhone', () => {
    it('follows the phone media query as it changes', () => {
        let matches = false;
        const listeners = new Set<() => void>();
        window.matchMedia = (query: string) => ({
            ...original(query),
            get matches() { return matches; },
            addEventListener: (_: string, fn: () => void) => listeners.add(fn),
            removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
        }) as unknown as MediaQueryList;

        const { result } = renderHook(() => useIsPhone());
        expect(result.current).toBe(false);

        act(() => { matches = true; listeners.forEach(fn => fn()); });
        expect(result.current).toBe(true);
    });
});
