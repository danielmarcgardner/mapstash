import { useSyncExternalStore } from "react";

// Below Ionic's `md` breakpoint (768px), where the split pane collapses the sidebar into a slide-out menu.
const PHONE = "(max-width: 767px)";

const subscribe = (onChange: () => void) => {
    const query = window.matchMedia(PHONE);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
};

export const useIsPhone = () => useSyncExternalStore(subscribe, () => window.matchMedia(PHONE).matches);
