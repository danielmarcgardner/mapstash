import { HOME } from "./constants/routes";

// Where to go after logging in: the page ProtectedRoute saved in the router state, if it's one of ours.
// "//host" and "/\host" are read by browsers as another site, so only a single leading "/" counts.
export const returnPath = (state: unknown): string => {
    const from = (state as { from?: unknown } | null)?.from;
    return typeof from === "string" && /^\/(?![/\\])/.test(from) ? from : HOME;
};
