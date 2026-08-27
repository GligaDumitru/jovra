import { z } from "zod";

// Shared between the signup form (client) and its Route Handler (server) —
// one schema, one source of truth. Full auth flow lands in Epic 2.
export const registerSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  email: z.email("Enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export type RegisterInput = z.infer<typeof registerSchema>;
