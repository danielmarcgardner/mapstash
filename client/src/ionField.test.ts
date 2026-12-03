import { useForm } from "./hooks/useForm";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ionField } from "./ionField";

const setup = () => renderHook(() => useForm({ initialValues: { title: "" } })).result;

describe("ionField", () => {
    it("has no class without an error or a caller class", () => {
        expect(ionField(setup().current, "title").className).toBeUndefined();
    });

    it("keeps the caller's class without an error", () => {
        expect(ionField(setup().current, "title", "w-full").className).toBe("w-full");
    });

    it("adds the invalid classes and the error text when the field has an error", () => {
        const form = setup();
        act(() => form.current.setFieldError("title", "Title is required"));
        const field = ionField(form.current, "title", "w-full");
        expect(field.className).toBe("w-full ion-invalid ion-touched");
        expect(field.errorText).toBe("Title is required");
    });

    it("writes the input value into the form", () => {
        const form = setup();
        act(() => ionField(form.current, "title").onIonInput(new CustomEvent("ionInput", { detail: { value: "Cafe" } })));
        expect(form.current.values.title).toBe("Cafe");
    });
});
