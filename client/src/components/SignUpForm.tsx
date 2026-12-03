import { IonButton, IonInput, IonInputPasswordToggle, IonSpinner } from '@ionic/react';
import { useDispatch } from 'react-redux';
import { useLocation, useNavigate } from 'react-router-dom';
import { useState, useMemo } from 'react';
import { useForm } from '../hooks/useForm';
import { loginSuccess } from '../state/slices/authSlice';
import { useSignupMutation } from '../state/api/authApi';
import AuthLayout from './AuthLayout';
import { LOGIN } from '../constants/routes';
import { returnPath } from '../returnPath';
import { ionField } from '../ionField';
import type { AuthError } from '../types/user';

export default function Signup() {
    const [signup, { isLoading }] = useSignupMutation();
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const location = useLocation();
    const [submitError, setSubmitError] = useState<string | null>(null);

    const form = useForm({
        initialValues: {
            email: '',
            password: '',
            firstName: '',
            lastName: '',
        },
        validate: {
            email: (value) => (/^\S+@\S+$/.test(value) ? null : 'Invalid email'),
            password: (value) => (value.length < 6 ? 'Password too short' : null),
            firstName: (value) => (value.trim() ? null : 'First name is required'),
            lastName: (value) => (value.trim() ? null : 'Last name is required'),
        },
    });

    // Switching screens keeps the page saved by ProtectedRoute; a successful login or sign-up returns to it.
    const navigateToLogin = useMemo(() => () => navigate(LOGIN, { state: location.state }), [navigate, location.state]);
    const navigateBack = useMemo(() => () => navigate(returnPath(location.state), { replace: true }), [navigate, location.state]);

    const handleSubmit = async (values: typeof form.values) => {
        if (isLoading) return;
        setSubmitError(null);
        try {
            const result = await signup(values).unwrap();
            dispatch(loginSuccess(result));
            navigateBack();
        } catch (err) {
            setSubmitError((err as { data?: AuthError })?.data?.errors?.join(' ') || 'Signup failed');
        }
    };
    const submit = form.onSubmit(handleSubmit);

    return (
        <AuthLayout title="Sign Up" onSubmit={submit}>
            <IonInput label="First Name" labelPlacement="floating" fill="outline" autocomplete="given-name"
                placeholder="Joe" {...ionField(form, 'firstName')} />
            <IonInput label="Last Name" labelPlacement="floating" fill="outline" autocomplete="family-name"
                placeholder="Smith" {...ionField(form, 'lastName')} />
            <IonInput label="Email" labelPlacement="floating" fill="outline" type="email" inputmode="email" autocomplete="email"
                placeholder="you@example.com" {...ionField(form, 'email')} />
            <IonInput label="Password" labelPlacement="floating" fill="outline" type="password" autocomplete="new-password"
                {...ionField(form, 'password')}>
                <IonInputPasswordToggle slot="end" />
            </IonInput>

            {submitError && <p role="alert" className="text-sm text-red-600">{submitError}</p>}

            <IonButton expand="block" disabled={isLoading} onClick={() => submit()}>
                {isLoading && <IonSpinner slot="start" name="crescent" />}
                Sign Up
            </IonButton>
            <button type="button" onClick={navigateToLogin} className="text-center text-sm text-blue-600 hover:underline cursor-pointer">
                Already have an account? Log in
            </button>
        </AuthLayout>
    );
}
