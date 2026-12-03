import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AuthLayout from './AuthLayout';

const renderLayout = (onSubmit = vi.fn()) =>
    render(
        <AuthLayout title="Log In" onSubmit={onSubmit}>
            <button type="submit">Go</button>
        </AuthLayout>,
    );

describe('AuthLayout', () => {
    it('renders the title', () => {
        renderLayout();
        expect(screen.getByRole('heading', { name: 'Log In' })).toBeInTheDocument();
    });

    it('calls onSubmit when the form is submitted', () => {
        const onSubmit = vi.fn((e: React.FormEvent<HTMLFormElement>) => e.preventDefault());
        renderLayout(onSubmit);
        fireEvent.click(screen.getByRole('button', { name: 'Go' }));
        expect(onSubmit).toHaveBeenCalledOnce();
    });

    it('has its own submit button, so Enter in a field submits even though the visible button is an IonButton', () => {
        render(<AuthLayout title="Log In" onSubmit={vi.fn()}><input aria-label="Email" /></AuthLayout>);
        const form = screen.getByLabelText('Email').closest('form')!;
        expect(form.querySelector('button[type=submit]')).not.toBeNull();
    });
});
