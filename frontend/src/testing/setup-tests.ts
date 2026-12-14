import '@testing-library/jest-dom/vitest';

import { configure } from '@testing-library/react';

import { db } from './mocks/db';
import { server } from './mocks/server';

// The whole suite runs at once, so give queries that wait for the UI a little
// more room than the one second the testing library allows by default.
configure({ asyncUtilTimeout: 3000 });

// Recent Node versions define a `localStorage` global of their own, which
// stops the test environment from exposing the jsdom one. Point it back at
// jsdom's so the app's storage code runs as it does in a browser.
const jsdomWindow = (globalThis as { jsdom?: { window: Window } }).jsdom
  ?.window;

if (jsdomWindow) {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: jsdomWindow.localStorage,
  });
}

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));

afterEach(() => {
  server.resetHandlers();
  db.reset();
  localStorage.clear();
});

afterAll(() => server.close());

// jsdom does not provide the browser APIs the Radix UI primitives rely on.
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

global.ResizeObserver = ResizeObserverMock;

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});

Element.prototype.scrollIntoView = () => {};
Element.prototype.hasPointerCapture = () => false;
Element.prototype.releasePointerCapture = () => {};
