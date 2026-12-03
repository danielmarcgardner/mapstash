import type { UseFormReturnType } from "@mantine/form";

// Binds a string field of a form to an Ionic input or textarea. Ionic shows errorText only on an ion-invalid,
// ion-touched field, so those classes go on with the error.
export const ionField = <Values extends Record<string, unknown>>(form: UseFormReturnType<Values>, name: keyof Values & string) => {
    const error = form.errors[name] as string | undefined;
    return {
        value: form.values[name] as string,
        onIonInput: (e: CustomEvent<{ value?: string | null }>) =>
            form.setFieldValue(name, (e.detail.value ?? "") as Parameters<typeof form.setFieldValue>[1]),
        errorText: error,
        className: error ? "ion-invalid ion-touched" : undefined,
    };
};
