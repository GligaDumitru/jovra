import { describe, expect, it } from "vitest";

import {
  VALIDATION_KEYS,
  fieldError,
  parseValidationMessage,
  validationMessage,
} from "@/lib/i18n/field-error";
import { TEST_VALIDATION_LABELS } from "@/lib/test/validation-labels";
import {
  defaultEmploymentEntry,
  employmentEntrySchema,
  personalDetailsSchema,
  resumeNameSchema,
} from "@/lib/validations/resume";

import en from "../../../messages/en.json";

describe("validationMessage", () => {
  it("is the bare key, or the key and the number after a colon", () => {
    expect(validationMessage("nameRequired")).toBe("nameRequired");
    expect(validationMessage("textMax", 120)).toBe("textMax:120");
  });
});

describe("parseValidationMessage", () => {
  it("splits a key and its number", () => {
    expect(parseValidationMessage("textMax:120")).toEqual({ key: "textMax", max: 120 });
    expect(parseValidationMessage("invalidEmail")).toEqual({ key: "invalidEmail", max: 0 });
  });

  it("returns null for anything that is not a known key", () => {
    expect(parseValidationMessage(undefined)).toBeNull();
    expect(parseValidationMessage("")).toBeNull();
    expect(parseValidationMessage("Invalid input")).toBeNull();
    expect(parseValidationMessage("constructor")).toBeNull();
  });
});

describe("fieldError", () => {
  it("fills the template with the number from the message", () => {
    expect(fieldError(TEST_VALIDATION_LABELS, "textMax:120")).toBe("Keep it under 120 characters");
  });

  it("shows a bare key's text", () => {
    expect(fieldError(TEST_VALIDATION_LABELS, "endBeforeStart")).toBe(
      "End date can't be before the start date",
    );
    expect(fieldError(TEST_VALIDATION_LABELS, "invalidEmail")).toBe("Enter a valid email");
  });

  it("falls back to the generic text for an unknown message, never the raw message", () => {
    expect(fieldError(TEST_VALIDATION_LABELS, "Invalid input")).toBe("Check this value");
    expect(fieldError(TEST_VALIDATION_LABELS, undefined)).toBe("Check this value");
  });
});

describe("the keys the resume schemas emit", () => {
  function messages(result: { error?: { issues: { message: string }[] } }) {
    return result.error?.issues.map((issue) => issue.message) ?? [];
  }

  const emitted = [
    ...messages(resumeNameSchema.safeParse("")),
    ...messages(resumeNameSchema.safeParse("x".repeat(500))),
    ...messages(
      personalDetailsSchema.safeParse({
        ...personalDetailsSchema.parse({
          fullName: "",
          headline: "",
          email: "",
          phone: "",
          phoneCountry: "",
          location: "",
          summary: "",
          locale: "",
          dateOfBirth: "",
          showDateOfBirth: false,
          maritalStatus: "",
          showMaritalStatus: false,
          nationality: "",
          photo: null,
          showPhoto: false,
        }),
        fullName: "x".repeat(500),
        email: "not an email",
      }),
    ),
    ...messages(
      employmentEntrySchema.safeParse({
        id: "1",
        ...defaultEmploymentEntry,
        startDate: "2023-06",
        endDate: "2023-01",
      }),
    ),
  ];

  it("covers every key", () => {
    const keys = new Set(emitted.map((message) => parseValidationMessage(message)?.key));
    expect([...keys].sort()).toEqual([...VALIDATION_KEYS].sort());
  });

  it("finds each one in messages/en.json", () => {
    for (const message of emitted) {
      const parsed = parseValidationMessage(message);
      expect(parsed, message).not.toBeNull();
      expect(en.Validation).toHaveProperty(parsed!.key);
    }
    expect(en.Validation).toHaveProperty("invalidInput");
  });
});
