import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { makeStore } from '../state/store';

// Renders `ui` at `path` (default "/") with a real store, plus a /login route to assert redirects against.
export const renderWithStore = (ui: ReactNode, store = makeStore(), path = '/') => {
    // Stands in for the login screen; data-from is the page ProtectedRoute saved to return to.
    const LoginPage = () => <div data-testid="login-page" data-from={(useLocation().state as { from?: string } | null)?.from}>Login page</div>;
    render(
        <MantineProvider>
            <Notifications />
            <Provider store={store}>
                <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
                    <Routes>
                        <Route path="/login" element={<LoginPage />} />
                        <Route path="/*" element={ui} />
                    </Routes>
                </MemoryRouter>
            </Provider>
        </MantineProvider>,
    );
    return store;
};
