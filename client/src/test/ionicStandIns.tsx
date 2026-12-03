/* eslint-disable react-refresh/only-export-components -- a test-only module, never hot-reloaded */
import { forwardRef, useEffect, useImperativeHandle, useRef, type ReactNode } from 'react';
import { vi } from 'vitest';

// Ionic's overlays and inputs don't work in jsdom: props never reach the elements and overlay state is global.
// Test files swap these in with vi.mock('@ionic/react'), spreading them over the real module, so each keeps the
// props a component relies on and stays queryable by role and label. Browsers run the real components.

type Dismiss = { onDidDismiss?: () => void };

export const IonModal = ({ isOpen, children, onDidDismiss, onDidPresent, breakpoints, initialBreakpoint, className, ...rest }: Dismiss & {
    isOpen?: boolean; children?: ReactNode; onDidPresent?: () => void; breakpoints?: number[]; initialBreakpoint?: number;
    className?: string; 'aria-label'?: string;
}) => {
    const present = useRef(onDidPresent);
    present.current = onDidPresent;
    useEffect(() => { if (isOpen) present.current?.(); }, [isOpen]);
    if (!isOpen) return null;
    return (
        <div role="dialog" aria-label={rest['aria-label']} className={className}
            data-breakpoints={breakpoints?.join(',')} data-initial-breakpoint={initialBreakpoint}
            onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onDidDismiss?.(); } }}>
            {children}
        </div>
    );
};

type OverlayButton = { text: string; role?: string; handler?: () => void };
const overlay = (role: 'alertdialog' | 'menu') => ({ isOpen, header, buttons = [], onDidDismiss }: Dismiss & {
    isOpen?: boolean; header?: string; buttons?: OverlayButton[];
}) => {
    if (!isOpen) return null;
    return (
        <div role={role} aria-label={header}>
            {buttons.map(button => (
                <button key={button.text} type="button" role={role === 'menu' ? 'menuitem' : undefined}
                    onClick={() => { button.handler?.(); onDidDismiss?.(); }}>{button.text}</button>
            ))}
        </div>
    );
};
export const IonAlert = overlay('alertdialog');
export const IonActionSheet = overlay('menu');

type IonValueEvent = { detail: { value: string | null } };

export const IonDatetime = ({ value, max, onIonChange, ...rest }: {
    value?: string | null; max?: string; onIonChange?: (e: IonValueEvent) => void; 'aria-label'?: string;
}) => (
    <input type="date" aria-label={rest['aria-label'] ?? 'Date'} max={max} defaultValue={value ?? undefined}
        onChange={e => onIonChange?.({ detail: { value: e.target.value } })} />
);

type FieldProps = {
    label?: string; 'aria-label'?: string; value?: string | null; placeholder?: string; errorText?: string;
    onIonInput?: (e: IonValueEvent) => void; onKeyDown?: (e: React.KeyboardEvent) => void;
};
const field = (Tag: 'input' | 'textarea') => forwardRef<{ setFocus: () => void }, FieldProps>(
    ({ label, value, placeholder, errorText, onIonInput, onKeyDown, ...rest }, ref) => {
        const el = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
        useImperativeHandle(ref, () => ({ setFocus: () => el.current?.focus() }));
        return (
            <label>
                {label}
                <Tag ref={el} value={value ?? ''} placeholder={placeholder} onKeyDown={onKeyDown} aria-label={rest['aria-label']}
                    onChange={e => onIonInput?.({ detail: { value: e.target.value } })} />
                {errorText && <span>{errorText}</span>}
            </label>
        );
    },
);
export const IonInput = field('input');
export const IonTextarea = field('textarea');

// Toasts are fire-and-forget; tests assert on what was presented.
export const presentToast = vi.fn();
export const useIonToast = () => [presentToast, () => {}];
