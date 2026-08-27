import { z } from "zod";

// Resume sections are draft/autosave state, not a gated submission — fields
// stay lenient (no "required") so saving mid-fill-out never blocks on an
// empty field the user hasn't gotten to yet. Format checks (email, url) still
// apply when a value is present.
export const personalDetailsSchema = z.object({
  fullName: z.string().trim().max(120, "Keep it under 120 characters"),
  headline: z.string().trim().max(160, "Keep it under 160 characters"),
  email: z.union([z.literal(""), z.email("Enter a valid email")]),
  phone: z.string().trim().max(40, "Keep it under 40 characters"),
  location: z.string().trim().max(120, "Keep it under 120 characters"),
  website: z.string().trim().max(200, "Keep it under 200 characters"),
  summary: z.string().trim().max(2000, "Keep it under 2000 characters"),
});

export type PersonalDetailsInput = z.infer<typeof personalDetailsSchema>;

export const defaultPersonalDetails: PersonalDetailsInput = {
  fullName: "",
  headline: "",
  email: "",
  phone: "",
  location: "",
  website: "",
  summary: "",
};
