import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { setupIonicReact } from '@ionic/react';

setupIonicReact();

// Ionic moves overlays (popovers and their content) out of React's tree, so unmounting doesn't remove them, and a
// later test could click a stale one. Once React has cleaned up, empty the page (one hook, because Vitest runs
// afterEach hooks in reverse order).
afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
});

// jsdom has no matchMedia, and Mantine's color scheme needs it.
window.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
});

// Node's Request rejects relative URLs that browsers resolve; RTK Query builds one per call.
const NodeRequest = globalThis.Request;
globalThis.Request = class extends NodeRequest {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
        super(typeof input === 'string' ? new URL(input, window.location.href) : input, init);
    }
};

// jsdom has no ResizeObserver, and Mantine's ScrollArea needs it.
globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
};

// jsdom has no scrollIntoView, and Mantine's Combobox scrolls the active option into view.
Element.prototype.scrollIntoView = () => {};
