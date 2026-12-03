import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useForm } from './useForm';

const setup = () => renderHook(() => useForm({
    initialValues: { title: '', tags: [] as string[], lat: null as number | null },
    validate: {
        title: (value) => (value.trim() ? null : 'Title is required'),
        lat: (value) => (value === null ? 'Pick a location' : null),
    },
})).result;

describe('useForm', () => {
    it('sets every error and skips the handler when invalid', () => {
        const form = setup();
        const handler = vi.fn();
        act(() => form.current.onSubmit(handler)());
        expect(form.current.errors).toEqual({ title: 'Title is required', lat: 'Pick a location' });
        expect(handler).not.toHaveBeenCalled();
    });

    it('calls the handler with the values when valid, and prevents the default submit', () => {
        const form = setup();
        const handler = vi.fn();
        const preventDefault = vi.fn();
        act(() => form.current.setValues({ title: 'Cafe', lat: 1 }));
        act(() => form.current.onSubmit(handler)({ preventDefault }));
        expect(handler).toHaveBeenCalledWith({ title: 'Cafe', tags: [], lat: 1 });
        expect(preventDefault).toHaveBeenCalled();
        expect(form.current.errors).toEqual({});
    });

    it("clears a field's error when its value changes", () => {
        const form = setup();
        act(() => form.current.onSubmit(vi.fn())());
        act(() => form.current.setFieldValue('title', 'Cafe'));
        expect(form.current.values.title).toBe('Cafe');
        expect(form.current.errors).toEqual({ lat: 'Pick a location' });
    });

    it('tracks dirty fields against the initial values, arrays included', () => {
        const form = setup();
        expect(form.current.isDirty('tags')).toBe(false);
        act(() => form.current.setFieldValue('tags', ['Coffee']));
        expect(form.current.isDirty('tags')).toBe(true);
        expect(form.current.isDirty('title')).toBe(false);
        act(() => form.current.setFieldValue('tags', []));
        expect(form.current.isDirty('tags')).toBe(false);
    });

    it('returns the latest values from getValues, even from a stale render', () => {
        const form = setup();
        const stale = form.current;
        act(() => stale.setValues({ title: 'Cafe' }));
        expect(stale.getValues().title).toBe('Cafe');
    });

    it('sets and clears a field error', () => {
        const form = setup();
        act(() => form.current.setFieldError('lat', "Couldn't load that place"));
        expect(form.current.errors.lat).toBe("Couldn't load that place");
        act(() => form.current.clearFieldError('lat'));
        expect(form.current.errors.lat).toBeUndefined();
    });
});
