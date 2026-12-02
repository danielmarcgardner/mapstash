import { TextInput, PasswordInput, Button, Alert, Anchor } from '@mantine/core';
import { useForm } from '@mantine/form';
import { useLocation, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { useState, useMemo } from 'react';
import { useLoginMutation } from '../state/api/authApi';
import { loginSuccess } from '../state/slices/authSlice';
import AuthLayout from './AuthLayout';
import { SIGNUP } from '../constants/routes';
import { returnPath } from '../returnPath';
import type { AuthError } from '../types/user';

export default function Login() {
    const [login, loginStatus] = useLoginMutation();
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const location = useLocation();
    const [submitError, setSubmitError] = useState<string | null>(null);
    const { isLoading } = loginStatus;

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
    const onAnchorClick = (e: React.MouseEvent) => {
        e.preventDefault();
        navigateToSignup();
    };  

    const handleSubmit = async (values: typeof form.values) => {
        setSubmitError(null);
        try {
            const result = await login(values).unwrap();
            dispatch(loginSuccess(result));
            navigateBack();
        } catch (err) {
            setSubmitError((err as { data?: AuthError })?.data?.errors?.join(' ') || 'Login failed');
        }
    };

    return (
        <AuthLayout title="Log In" onSubmit={form.onSubmit(handleSubmit)}>
            <TextInput
                label="Email"
                placeholder="you@example.com"
                {...form.getInputProps('email')}
            />

            <PasswordInput
                label="Password"
                placeholder="••••••••"
                {...form.getInputProps('password')}
            />

            {submitError && (
                <Alert color="red" radius="sm">
                    {submitError}
                </Alert>
            )}

            <Button fullWidth type="submit"  loading={isLoading}>
                Log In
            </Button>
            <Anchor
                onClick={onAnchorClick}
                underline="hover"
                className="text-center mt-4"
            >
                Don't have an account? Sign up
            </Anchor>
        </AuthLayout>
    );
}
  