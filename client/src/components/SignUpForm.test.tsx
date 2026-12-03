import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SignUpForm from './SignUpForm';
import { jsonResponse, stubFetch } from '../test/fetchStub';
import { renderWithStore } from '../test/renderWithStore';
import { getIonButton } from '../test/ionic';

// Ionic's inputs don't work in jsdom; the shared stand-ins keep their labels, values and errors.
vi.mock('@ionic/react', async () => ({
    ...(await vi.importActual<typeof import('@ionic/react')>('@ionic/react')),
    ...(await vi.importActual<typeof import('../test/ionicStandIns')>('../test/ionicStandIns')),
}));

afterEach(() => vi.unstubAllGlobals());

describe('SignUpForm', () => {
    it('shows every API error message', async () => {
        stubFetch({
            'POST /api/signup': () => jsonResponse(422, { errors: ['Email has already been taken', 'Password is too short'] }),
        });
        renderWithStore(<SignUpForm />);
        fireEvent.change(screen.getByLabelText('First Name'), { target: { value: 'Ada' } });
        fireEvent.change(screen.getByLabelText('Last Name'), { target: { value: 'Lovelace' } });
        fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@b.co' } });
        fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password1' } });
        fireEvent.click(getIonButton('Sign Up'));
        expect(await screen.findByText('Email has already been taken Password is too short')).toBeInTheDocument();
    });

    it('shows every field error and sends nothing when empty', async () => {
        const { count } = stubFetch({});
        renderWithStore(<SignUpForm />);
        fireEvent.click(getIonButton('Sign Up'));
        for (const message of ['First name is required', 'Last name is required', 'Invalid email', 'Password too short']) {
            expect(await screen.findByText(message)).toBeInTheDocument();
        }
        expect(count('POST', '/api/signup')).toBe(0);
    });
});
