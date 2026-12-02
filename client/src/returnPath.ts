import { HOME, LOGIN, SIGNUP } from "./constants/routes";

// Where to go after logging in: the page ProtectedRoute saved in the router state, if it's one of ours.
// "//host" and "/\host" are read by browsers as another site, so only a single leading "/" counts.
// The login and sign-up pages never count, so logging in can't land back on them.
export const returnPath = (state: unknown): string => {
    const from = (state as { from?: unknown } | null)?.from;
    if (typeof from !== "string" || !/^\/(?![/\\])/.test(from)) return HOME;
    const pathname = from.split(/[?#]/)[0];
    return pathname === LOGIN || pathname === SIGNUP ? HOME : from;
};
