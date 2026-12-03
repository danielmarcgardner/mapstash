import { useCallback, useMemo, useRef, useState } from "react";

type Errors<Values> = Partial<Record<keyof Values & string, string>>;
type Validate<Values> = { [K in keyof Values]?: (value: Values[K], values: Values) => string | null };

// Deep equality for this app's values (strings, numbers, nulls and arrays of them). Array order counts, as in Mantine.
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// The small slice of @mantine/form this app used: values, submit-time validation, per-field errors and dirty checks.
export const useForm = <Values extends Record<string, unknown>>({ initialValues, validate = {} }: {
    initialValues: Values;
    validate?: Validate<Values>;
}) => {
    const [initial] = useState(initialValues);
    const [values, setValuesState] = useState(initialValues);
    const [errors, setErrors] = useState<Errors<Values>>({});
    // getValues() reads this, so code after an await sees the latest values rather than a stale render's.
    const latest = useRef(values);

    const update = useCallback((next: (prev: Values) => Values) => {
        latest.current = next(latest.current);
        setValuesState(latest.current);
    }, []);
    const setFieldError = useCallback((name: keyof Values & string, error: string) => setErrors(e => ({ ...e, [name]: error })), []);
    const clearFieldError = useCallback((name: keyof Values & string) => setErrors(e => {
        const { [name]: _cleared, ...rest } = e; // eslint-disable-line @typescript-eslint/no-unused-vars
        return rest as Errors<Values>;
    }), []);

    return useMemo(() => ({
        values,
        errors,
        getValues: () => latest.current,
        // Typing in a field clears its error, as Mantine did.
        setFieldValue: <K extends keyof Values & string>(name: K, value: Values[K]) => {
            update(prev => ({ ...prev, [name]: value }));
            clearFieldError(name);
        },
        setValues: (partial: Partial<Values>) => update(prev => ({ ...prev, ...partial })),
        setFieldError,
        clearFieldError,
        // Takes any string, so keys from Object.entries(values) work, as Mantine's did.
        isDirty: (name: string) => !same(latest.current[name], initial[name]),
        // Validates every field on submit; calls the handler only when all pass.
        onSubmit: (handler: (values: Values) => unknown) => (event?: { preventDefault?: () => void }) => {
            event?.preventDefault?.();
            const current = latest.current;
            const found: Errors<Values> = {};
            for (const name of Object.keys(validate) as (keyof Values & string)[]) {
                const error = validate[name]?.(current[name], current);
                if (error) found[name] = error;
            }
            setErrors(found);
            if (Object.keys(found).length === 0) handler(current);
        },
    }), [values, errors, initial, update, setFieldError, clearFieldError, validate]);
};

export type FormReturn<Values extends Record<string, unknown>> = ReturnType<typeof useForm<Values>>;
