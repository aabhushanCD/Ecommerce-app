import { z } from "zod";

export const createUserZodSchema = z.object({
  name: z.string().min(3, "Name must be at least 3 characters"),

  email: z.email("Enter a valid email"),

  phoneNumber: z
    .string()
    .min(10, "Phone number must be at least 10 digits")
    .optional(),

  password: z.string().min(8, "Password must be at least 8 characters"),

  role: z.enum(["admin", "customer", "seller"]).default("customer"),
});

export type CreateUserDTO = z.infer<typeof createUserZodSchema>;
