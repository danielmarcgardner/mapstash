import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { useEffect } from 'react';
import { useGetCurrentUserQuery } from '../state/api/authApi';
import { loginSuccess } from '../state/slices/authSlice';
import type { RootState } from '../state/store';
import FullPageLoader from '../components/FullPageLoader';
import { LOGIN } from '../constants/routes';

export default function ProtectedRoute() {
    const token = useSelector((state: RootState) => state.auth.token);
    const dispatch = useDispatch();
    const location = useLocation();

    const {
        data: currentUser,
        isLoading,
        isSuccess,
        isError,
    } = useGetCurrentUserQuery(undefined, {
        skip: !token,
    });

    useEffect(() => {
        if (isSuccess && currentUser && token) {
            dispatch(loginSuccess({ user: currentUser, token }));
        }
    }, [isSuccess, currentUser, dispatch, token]);

    // A 401 already cleared the token in baseApi, so this redirect covers expired and revoked tokens.
    // The page asked for rides along, so logging in returns there (see returnPath).
    if (!token) {
        return <Navigate to={LOGIN} replace state={{ from: location.pathname + location.search }} />;
    }

    if (isLoading) {
        return <FullPageLoader />;
    }

    // Any other failure (500, network) keeps the session; a refresh during an outage shouldn't log the user out.
    if (isError) {
        return <div role="alert" className="p-4 text-red-600">Something went wrong. Please try again later.</div>;
    }

    return <Outlet />;
}