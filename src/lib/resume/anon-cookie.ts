// Shared between proxy.ts (assigns the cookie) and the resume service
// (reads it) so the name can't drift between the two.
export const ANON_DRAFT_COOKIE = "jovra_anon_draft";
