import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LoginForm from './LoginForm';
import { jsonResponse, stubFetch } from '../test/fetchStub';
import { renderWithStore } from '../test/renderWithStore';
import { getIonButton } from '../test/ionic';

// Ionic's inputs don't work in jsdom; the shared stand-ins keep their labels, values and errors.
vi.mock('@ionic/react', async () => ({
    ...(await vi.importActual<typeof import('@ionic/react')>('@ionic/react')),
    ...(await vi.importActual<typeof import('../test/ionicStandIns')>('../test/ionicStandIns')),
}));

const fillAndSubmit = () => {
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@b.co' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password1' } });
    fireEvent.click(getIonButton('Log In'));
};

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
});

describe('LoginForm', () => {
    it('shows the API error message', async () => {
        stubFetch({ 'POST /api/login': () => jsonResponse(401, { errors: ['Invalid email or password'] }) });
        renderWithStore(<LoginForm />);
        fillAndSubmit();
        expect(await screen.findByText('Invalid email or password')).toBeInTheDocument();
    });

    it('stores the token on success without logging to the console', async () => {
        const log = vi.spyOn(console, 'log');
        stubFetch({ 'POST /api/login': () => ({ user: { id: 1, email: 'a@b.co', first_name: 'A', last_name: 'B' }, token: 'abc' }) });
        const store = renderWithStore(<LoginForm />);
        fillAndSubmit();
        await vi.waitFor(() => expect(store.getState().auth.token).toBe('abc'));
        expect(log).not.toHaveBeenCalled();
    });

    it('shows field errors under the fields and sends nothing when empty', async () => {
        const { count } = stubFetch({});
        renderWithStore(<LoginForm />);
        fireEvent.click(getIonButton('Log In'));
        expect(await screen.findByText('Invalid email')).toBeInTheDocument();
        expect(screen.getByText('Password must be at least 6 characters')).toBeInTheDocument();
        expect(count('POST', '/api/login')).toBe(0);
    });

    it('submits on Enter, through the form', async () => {
        stubFetch({ 'POST /api/login': () => ({ user: { id: 1, email: 'a@b.co', first_name: 'A', last_name: 'B' }, token: 'abc' }) });
        const store = renderWithStore(<LoginForm />);
        fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@b.co' } });
        fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password1' } });
        fireEvent.submit(screen.getByLabelText('Password').closest('form')!);
        await vi.waitFor(() => expect(store.getState().auth.token).toBe('abc'));
    });
});
