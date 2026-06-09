import { z } from "zod";

export const getUserZodSchema = z.object({
  email: z.email("Enter a valid email"),
  password: z.string().min(8, "Please Enter a Valid Password").optional(),
});

export type GetUserDTO = z.infer<typeof getUserZodSchema>;
