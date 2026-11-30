// expect: clean
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { FormProvider, useForm } from "react-hook-form";
import { z } from "zod";

import { FormActions } from "@/components/shared/forms/form-actions";
import { FormInput } from "@/components/shared/forms/form-input";
import { FormNumberInput } from "@/components/shared/forms/form-number-input";
import { optionalNumberInput } from "@/lib/forms/validation";

const schema = z.object({
  name: z.string().trim().min(1),
  budget: optionalNumberInput({ min: 0 }),
});

export function ExampleForm({ onSave }: { onSave: (values: z.output<typeof schema>) => void }) {
  const form = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", budget: "" },
  });

  return (
    <FormProvider {...form}>
      <form noValidate onSubmit={(event) => void form.handleSubmit(onSave)(event)}>
        <FormInput control={form.control} name="name" label="Name" required />
        <FormNumberInput control={form.control} name="budget" label="Budget" />
        <FormActions />
      </form>
    </FormProvider>
  );
}
