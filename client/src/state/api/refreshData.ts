import { baseApi } from "./baseApi";
import type { AppDispatch } from "../store";

// Pull-to-refresh: refetch places, tags and lists everywhere they're shown, then hide the spinner.
export const refreshData = (dispatch: AppDispatch, done: () => void) => {
    dispatch(baseApi.util.invalidateTags(['Place', 'Tag', 'List']));
    done();
};
