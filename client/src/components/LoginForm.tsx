import { IonButton, IonInput, IonInputPasswordToggle, IonSpinner } from '@ionic/react';
import { useForm } from '../hooks/useForm';
import { useLocation, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { useState, useMemo } from 'react';
import { useLoginMutation } from '../state/api/authApi';
import { loginSuccess } from '../state/slices/authSlice';
import AuthLayout from './AuthLayout';
import { SIGNUP } from '../constants/routes';
import { returnPath } from '../returnPath';
import { ionField } from '../ionField';
import type { AuthError } from '../types/user';

export default function Login() {
    const [login, { isLoading }] = useLoginMutation();
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const location = useLocation();
    const [submitError, setSubmitError] = useState<string | null>(null);

    const form = useForm({
        initialValues: {
            email: '',
            password: '',
        },
        validate: {
            email: (value) => (/^\S+@\S+$/.test(value) ? null : 'Invalid email'),
            password: (value) =>
                value.length < 6 ? 'Password must be at least 6 characters' : null,
        },
    });

    // Switching screens keeps the page saved by ProtectedRoute; a successful login or sign-up returns to it.
    const navigateToSignup = useMemo(() => () => navigate(SIGNUP, { state: location.state }), [navigate, location.state]);
    const navigateBack = useMemo(() => () => navigate(returnPath(location.state), { replace: true }), [navigate, location.state]);

    const handleSubmit = async (values: typeof form.values) => {
        if (isLoading) return;
        setSubmitError(null);
        try {
            const result = await login(values).unwrap();
            dispatch(loginSuccess(result));
            navigateBack();
        } catch (err) {
            setSubmitError((err as { data?: AuthError })?.data?.errors?.join(' ') || 'Login failed');
        }
    };
    const submit = form.onSubmit(handleSubmit);

    return (
        <AuthLayout title="Log In" onSubmit={submit}>
            <IonInput label="Email" labelPlacement="floating" fill="outline" type="email" inputmode="email" autocomplete="email"
                placeholder="you@example.com" {...ionField(form, 'email')} />
            <IonInput label="Password" labelPlacement="floating" fill="outline" type="password" autocomplete="current-password"
                {...ionField(form, 'password')}>
                <IonInputPasswordToggle slot="end" />
            </IonInput>

            {submitError && <p role="alert" className="text-sm text-red-600">{submitError}</p>}

            <IonButton expand="block" disabled={isLoading} onClick={() => submit()}>
                {isLoading && <IonSpinner slot="start" name="crescent" />}
                Log In
            </IonButton>
            <button type="button" onClick={navigateToSignup} className="text-center text-sm text-blue-600 hover:underline cursor-pointer">
                Don't have an account? Sign up
            </button>
        </AuthLayout>
    );
}
