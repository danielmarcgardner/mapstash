import { screen, within } from '@testing-library/react';

// Ionic renders its native buttons inside shadow DOM, so Testing Library can't see their roles or labels.
// These find the Ionic host element by its visible (light DOM) text instead.

// Text on an <ion-button> or inside it, so a heading with the same words doesn't match.
const ON_BUTTON = 'ion-button, ion-button *';

// An <ion-button> by its text, e.g. "Add place".
export const findIonButton = async (text: string) =>
    (await screen.findByText(text, { selector: ON_BUTTON })).closest('ion-button') as HTMLElement;

// An <ion-segment-button> by its label, e.g. "Visited 1" or /^To visit/.
export const findSegmentButton = async (label: string | RegExp) =>
    (await screen.findByText(label)).closest('ion-segment-button') as HTMLElement;
export const getSegmentButton = (label: string | RegExp) =>
    screen.getByText(label).closest('ion-segment-button') as HTMLElement;

// Whether a segment button is the selected one. Ionic's `value` props don't reach the elements in jsdom, so the
// app marks the selected button with data-selected.
export const isSegmentSelected = (button: HTMLElement) => button.getAttribute('data-selected') === 'true';

// An <ion-button> by its text inside `container` (default: the whole page), for buttons outside Testing Library's roles.
export const getIonButton = (text: string, container: HTMLElement = document.body) =>
    within(container).getByText(text, { selector: ON_BUTTON }).closest('ion-button') as HTMLElement;
