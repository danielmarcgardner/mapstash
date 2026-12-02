import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { makeStore } from './state/store';
import { loginSuccess } from './state/slices/authSlice';
import { stubFetch } from './test/fetchStub';

// The map needs Google Maps; these tests are about routing, so the dashboard is a marker.
vi.mock('./components/Dashboard', () => ({ default: () => <div>Dashboard stub</div> }));

const user = { id: 1, email: 'a@b.co', first_name: 'A', last_name: 'B' };

// The real App (IonApp + IonReactRouter) at `path`, as main.tsx mounts it.
const renderApp = (path: string, loggedIn = false) => {
    window.history.replaceState(null, '', path);
    stubFetch({ 'GET /api/users/me': () => user });
    const store = makeStore();
    if (loggedIn) store.dispatch(loginSuccess({ user, token: 'abc' }));
    render(
        <MantineProvider>
            <Provider store={store}>
                <App />
            </Provider>
        </MantineProvider>,
    );
};

afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
});

describe('App routing with Ionic', () => {
    it('sends a logged-out user at / to the login page', async () => {
        renderApp('/');
        expect(await screen.findByRole('button', { name: 'Log In' })).toBeInTheDocument();
        expect(window.location.pathname).toBe('/login');
    });

    it('moves between login and sign up', async () => {
        renderApp('/login');
        fireEvent.click(await screen.findByText("Don't have an account? Sign up"));
        expect(await screen.findByRole('button', { name: 'Sign Up' })).toBeInTheDocument();
        expect(window.location.pathname).toBe('/signup');

        fireEvent.click(screen.getByText('Already have an account? Log in'));
        await vi.waitFor(() => expect(window.location.pathname).toBe('/login'));
        expect(await screen.findByRole('button', { name: 'Log In' })).toBeInTheDocument();
    });

    // Ionic keeps the dashboard page mounted after redirecting to /login, so this runs through the real outlet.
    it('returns to the filtered page a logged-out user opened, after logging in', async () => {
        renderApp('/?tags=1,2&visited=to-visit');
        stubFetch({
            'POST /api/login': () => ({ user, token: 'abc' }),
            'GET /api/users/me': () => user,
        });
        fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'a@b.co' } });
        fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password1' } });
        fireEvent.click(screen.getByRole('button', { name: 'Log In' }));

        await vi.waitFor(() => expect(window.location.pathname + window.location.search).toBe('/?tags=1,2&visited=to-visit'));
        expect(await screen.findByText('Dashboard stub')).toBeInTheDocument();
    });

    it('shows the dashboard as an Ionic page for a logged-in user', async () => {
        renderApp('/', true);
        const dashboard = await screen.findByText('Dashboard stub');
        expect(dashboard.closest('.ion-page')).not.toBeNull();
    });
});
