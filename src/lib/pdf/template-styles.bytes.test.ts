import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import { getCoverLetterCss, getTemplateCss } from "@/lib/pdf/template-styles";
import {
  COVER_LETTER_TEMPLATE_IDS,
  type CoverLetterTemplateId,
  TEMPLATE_IDS,
  type TemplateId,
} from "@/lib/validations/resume";

// Spec 0012, AC-5: a byte for byte fingerprint of every template's final
// CSS (scoped to its data-template, shared blocks included), recorded from
// the code before the slice that tidied template-styles.ts. A refactor of
// that file must leave every hash alone. A change that means to restyle a
// template updates its hash here on purpose, alongside the visual suite.
const TEMPLATE_CSS_SHA256: Record<TemplateId, string> = {
  minimal: "083d1bd46e983c16ca93b6d25e3cc9c0fd4375e12b8adf15e733ce90de9f13d5",
  modern: "e89f1317833ca9a3f5a3b649eb94c457323372e10363a25f8f90760bbf33749a",
  classic: "587847df8ac8deebc4ec94e21eac87332782beeef1b931b4f3abbab1f1c4e58a",
  essential: "72d85fa1413c57dce398367eaba686ed29ef91977e415bdc09cc024750b1da04",
  professional: "1a9ca86c2b4f621401f5016444b0cec302e5fa9443f7923ad2db7945f7836c2a",
  signal: "cc8b7cc097a8c0bafdfc897f037ac7a78059491bace87c5905dba09c72d117f2",
  fieldnote: "b0ce95698b22a602e6a328b1709fe6e4d02a0cba684e29e3c6f64cdffbc3a081",
  numeral: "1e48a2f64c90b82d7fa97e77416b5d00af12506626665d19abb2493272edfb72",
  fullstop: "150f73e9655c2b97c085a46d1e12d8221901a6260a2a95ee9705489e80ab041e",
  banner: "eb007a972268955ecfe08f37d1e204d691c9142261e56bf1d530fdc6545d65a8",
  foundry: "b71a1a64f94588baff6d4598ab49c8c742e2d353eae63bb554ea2627c12105a7",
  council: "858bf7ee0cd8c6553fdd5f64679b7fbf83167d29386bb39c1d0b59bd8fe30df9",
  confetti: "0fc7579149105f7a4e7b9c49f43ec67e84f877413f6655ef67af2b56a042c4ce",
  ledger: "7aba201b7c7b004d71578c8a93a1154da46ad218eebb6537e2b035eda0b2df83",
  atelier: "522703803d3eea4262bde35ba4cb913c583111d94d3b2a7a1ada95586c8baea3",
  milan: "8da9f8df4e2cb60cff82667ae1d18a0e011a87f34215389c04269390916d22a0",
};

const COVER_LETTER_CSS_SHA256: Record<CoverLetterTemplateId, string> = {
  formal: "5556954df974e472c4a00bbb2f1cf8c2f9c5cadf29f5cbeef3fd1d5d0b53881a",
  modern: "e5a42ce9d60663467a663da56ab034d4c3a1f84d3ab70ab069b35e853845bcfb",
};

function sha256(text: string) {
  return createHash("sha256").update(text).digest("hex");
}

describe("template CSS is byte for byte unchanged", () => {
  it.each(TEMPLATE_IDS)("resume template %s", (id) => {
    const css = getTemplateCss(id);
    expect(sha256(css)).toBe(TEMPLATE_CSS_SHA256[id]);
    // The cached second read is the same string.
    expect(getTemplateCss(id)).toBe(css);
  });

  it.each(COVER_LETTER_TEMPLATE_IDS)("cover letter template %s", (id) => {
    expect(sha256(getCoverLetterCss(id))).toBe(COVER_LETTER_CSS_SHA256[id]);
  });
});
