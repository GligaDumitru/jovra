import { formatMessage } from "@/lib/i18n/format";

// The form messages the resume schemas emit (spec 0012, AC-7). A Zod
// message is a key from the `Validation` catalog namespace, not English,
// so the same schema serves every locale. A message that needs a number
// carries it after a colon: `textMax:120`.
export const VALIDATION_KEYS = [
  "textMax",
  "nameRequired",
  "endBeforeStart",
  "invalidEmail",
] as const;
export type ValidationKey = (typeof VALIDATION_KEYS)[number];

// The raw catalog templates, `{max}` still in place, plus the fallback
// for a message that is not one of the keys above.
export type ValidationLabels = Record<ValidationKey | "invalidInput", string>;

export function validationMessage(key: ValidationKey, max?: number): string {
  return max === undefined ? key : `${key}:${max}`;
}

export function parseValidationMessage(
  message: string | undefined,
): { key: ValidationKey; max: number } | null {
  const [key, max] = (message ?? "").split(":");
  if (!(VALIDATION_KEYS as readonly string[]).includes(key)) {
    return null;
  }
  return { key: key as ValidationKey, max: Number(max ?? 0) };
}

// The translated text for a form field's Zod message.
export function fieldError(labels: ValidationLabels, message: string | undefined): string {
  const parsed = parseValidationMessage(message);
  if (!parsed) {
    return labels.invalidInput;
  }
  return formatMessage(labels[parsed.key], { max: parsed.max });
}
