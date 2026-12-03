import { fireEvent, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Header from './Header';
import { makeStore } from '../state/store';
import { loginSuccess } from '../state/slices/authSlice';
import { jsonResponse, stubFetch } from '../test/fetchStub';
import { renderWithStore } from '../test/renderWithStore';
import { findIonButton } from '../test/ionic';

// Ionic presents popovers through a global overlay stack that outlives each test in jsdom, so a later test's popover
// never opens. The stand-in shows its content while isOpen, which is all Header relies on.
vi.mock('@ionic/react', async () => {
    const actual = await vi.importActual<typeof import('@ionic/react')>('@ionic/react');
    const IonPopover = ({ isOpen, children }: { isOpen: boolean; children?: ReactNode }) =>
        isOpen ? <div role="dialog" aria-label="Account">{children}</div> : null;
    return { ...actual, IonPopover };
});

const user = { id: 1, email: 'a@b.co', first_name: 'ada', last_name: 'lovelace' };

const renderHeader = (onAddPlace = vi.fn()) => {
    const store = makeStore();
    store.dispatch(loginSuccess({ user, token: 'abc' }));
    renderWithStore(<Header onAddPlace={onAddPlace} />, store);
    return store;
};

// The account button shows the initials and opens a popover with Log out.
const logOut = async () => {
    fireEvent.click(await findIonButton('AL'));
    fireEvent.click(await screen.findByText('Log out'));
};

afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
});

describe('Header', () => {
    it('shows uppercase initials', async () => {
        stubFetch({ 'GET /api/users/me': () => user });
        renderHeader();
        expect(await screen.findByText('AL')).toBeInTheDocument();
    });

    it('shows ? instead of undefined when names are empty', async () => {
        stubFetch({ 'GET /api/users/me': () => ({ ...user, first_name: '', last_name: '' }) });
        renderHeader();
        expect(await screen.findByText('?')).toBeInTheDocument();
        expect(screen.queryByText(/undefined/)).not.toBeInTheDocument();
    });

    it('logs out: revokes the token on the server, clears it and goes to /login', async () => {
        const { calls } = stubFetch({ 'GET /api/users/me': () => user, 'DELETE /api/logout': () => jsonResponse(204) });
        const store = renderHeader();
        await logOut();

        expect(await screen.findByText('Login page')).toBeInTheDocument();
        expect(calls.find(c => c.method === 'DELETE')).toMatchObject({ path: '/api/logout', auth: 'Bearer abc' });
        expect(store.getState().auth.token).toBeNull();
        expect(localStorage.getItem('token')).toBeNull();
    });

    it('still clears the session when the logout request fails', async () => {
        stubFetch({ 'GET /api/users/me': () => user, 'DELETE /api/logout': () => jsonResponse(500) });
        const store = renderHeader();
        await logOut();

        expect(await screen.findByText('Login page')).toBeInTheDocument();
        expect(store.getState().auth.token).toBeNull();
    });

    it('opens the place form from Add place', async () => {
        stubFetch({ 'GET /api/users/me': () => user });
        const onAddPlace = vi.fn();
        renderHeader(onAddPlace);
        fireEvent.click(await findIonButton('Add place'));
        expect(onAddPlace).toHaveBeenCalledOnce();
    });


    it('opens the account popover with Log out', async () => {
        stubFetch({ 'GET /api/users/me': () => user });
        renderHeader();
        expect(screen.queryByText('Log out')).not.toBeInTheDocument();
        fireEvent.click(await findIonButton('AL'));
        expect(await screen.findByRole('dialog', { name: 'Account' })).toHaveTextContent('Log out');
    });
});
