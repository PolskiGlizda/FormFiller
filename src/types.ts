import { z } from "zod";

export const FormConfigSchema = z.object({
  url:        z.string().url(),
  headless:   z.boolean().default(true),
  submitForm: z.boolean().default(true),
});

export type FormConfig = z.infer<typeof FormConfigSchema>;
