import './instrument'; // first, so Sentry sees errors from everything below
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import * as Sentry from '@sentry/react';
import { Provider } from 'react-redux';
import { setupIonicReact } from '@ionic/react';
import { store } from './state/store';
import './index.css'
import App from './App.tsx'
// Ionic's required CSS is imported in index.css, layered under Tailwind's utilities.
import './theme/variables.css';

setupIonicReact();


createRoot(document.getElementById('root')!, {
  // React 19 error hooks report render errors to Sentry.
  onUncaughtError: Sentry.reactErrorHandler(),
  onCaughtError: Sentry.reactErrorHandler(),
  onRecoverableError: Sentry.reactErrorHandler(),
}).render(
  <StrictMode>
    <Provider store={store}>
      <App />
    </Provider>
  </StrictMode>,
);