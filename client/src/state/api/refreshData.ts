import { baseApi } from "./baseApi";
import type { AppDispatch } from "../store";

// Pull-to-refresh: refetch places, tags and lists everywhere they're shown, and hide the spinner only once those
// requests finish. A failed refetch shows up where the data is shown (the map's and the sidebar's error states).
export const refreshData = async (dispatch: AppDispatch, done: () => void) => {
    dispatch(baseApi.util.invalidateTags(['Place', 'Tag', 'List']));
    try {
        await new Promise(resolve => setTimeout(resolve)); // let the invalidation start its refetches
        await Promise.allSettled(dispatch(baseApi.util.getRunningQueriesThunk()));
    } finally {
        done();
    }
};
