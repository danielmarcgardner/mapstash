import type { ReactNode } from 'react';

export default function AuthLayout({
    title,
    children,
    onSubmit,
}: {
    title: string;
    children: ReactNode;
    onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
}) {
    return (
        <div className="w-full max-w-md mx-auto mt-8 px-4">
            <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4 bg-white p-6 shadow-md rounded-xl">
                <h2 className="text-2xl font-bold text-center">{title}</h2>
                {children}
                {/* The visible submit is an IonButton; this lets Enter in a field submit the form. */}
                <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true" />
            </form>
        </div>
    );
}
