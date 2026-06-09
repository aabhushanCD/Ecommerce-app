import { z } from "zod";

export const googleLoginSchema = z.object({
  email: z.string().email(),
  googleId: z.string(),
  name: z.string(),
});

export type GoogleLoginSchema = z.infer<typeof googleLoginSchema>;
