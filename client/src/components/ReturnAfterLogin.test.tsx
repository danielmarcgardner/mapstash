import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LoginForm from './LoginForm';
import SignUpForm from './SignUpForm';
import ProtectedRoute from './ProtectedRoute';
import { makeStore } from '../state/store';
import { stubFetch } from '../test/fetchStub';
import { returnPath } from '../returnPath';
import { getIonButton } from '../test/ionic';

// Ionic's inputs don't work in jsdom; the shared stand-ins keep their labels, values and errors.
vi.mock('@ionic/react', async () => ({
    ...(await vi.importActual<typeof import('@ionic/react')>('@ionic/react')),
    ...(await vi.importActual<typeof import('../test/ionicStandIns')>('../test/ionicStandIns')),
}));

const user = { id: 1, email: 'a@b.co', first_name: 'A', last_name: 'B' };

// Shows where the user ended up inside the protected area.
const Probe = () => {
    const { pathname, search } = useLocation();
    return <output data-testid="landed">{pathname + search}</output>;
};

// The app's real auth routes (App.tsx), starting logged out at `path`.
const renderApp = (path: string) => {
    stubFetch({
        'POST /api/login': () => ({ user, token: 'abc' }),
        'POST /api/signup': () => ({ user, token: 'abc' }),
        'GET /api/users/me': () => user,
    });
    render(
        <MantineProvider>
            <Provider store={makeStore()}>
                <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
                    <Routes>
                        <Route path="/login" element={<LoginForm />} />
                        <Route path="/signup" element={<SignUpForm />} />
                        <Route path="/" element={<ProtectedRoute><Probe /></ProtectedRoute>} />
                    </Routes>
                </MemoryRouter>
            </Provider>
        </MantineProvider>,
    );
};

const logIn = async () => {
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'a@b.co' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password1' } });
    fireEvent.click(getIonButton('Log In'));
};

afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
});

describe('Returning to the original page after logging in', () => {
    const filtered = '/?tags=1,2&visited=to-visit';

    it('lands on the page the user opened while logged out', async () => {
        renderApp(filtered);
        await logIn();
        expect(await screen.findByTestId('landed')).toHaveTextContent(filtered);
    });

    it('keeps that page through a switch to sign up', async () => {
        renderApp(filtered);
        fireEvent.click(await screen.findByText("Don't have an account? Sign up"));
        fireEvent.change(await screen.findByLabelText('First Name'), { target: { value: 'Ada' } });
        fireEvent.change(screen.getByLabelText('Last Name'), { target: { value: 'Lovelace' } });
        fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@b.co' } });
        fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password1' } });
        fireEvent.click(getIonButton('Sign Up'));
        expect(await screen.findByTestId('landed')).toHaveTextContent(filtered);
    });

    it('lands on / when the login page was opened directly', async () => {
        renderApp('/login');
        await logIn();
        expect(await screen.findByTestId('landed')).toHaveTextContent(/^\/$/);
    });
});

describe('returnPath', () => {
    it('keeps a same-app path with its query', () => {
        expect(returnPath({ from: '/?tags=1' })).toBe('/?tags=1');
    });

    it.each([
        ['a protocol-relative URL', { from: '//evil.com' }],
        ['a backslash trick', { from: '/\\evil.com' }],
        ['a full URL', { from: 'https://evil.com' }],
        ['a non-string', { from: 42 }],
        ['no saved page', undefined],
        ['an empty state', {}],
        ['the login page', { from: '/login' }],
        ['the sign-up page', { from: '/signup?x=1' }],
    ])('falls back to / for %s', (_name, state) => {
        expect(returnPath(state)).toBe('/');
    });
});
