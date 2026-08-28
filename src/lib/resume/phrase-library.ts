// Static phrase/example bank (PRD §3.8, §8.5, §17.8) — deliberately NOT the
// AI rewrite feature (rewriteBulletAction, src/app/actions/ai.ts). That
// feature needs existing text to improve; this one exists for the genuinely
// blank-field case, where recognition (edit a pre-written example) is
// easier than recall (write one from nothing) — the same reasoning the PRD
// gives in §8.5. Filtered by job title, with a generic fallback for
// anything unmatched (§17.8: never a dead "no suggestions" end).

type PhraseCategory =
  | "engineering"
  | "design"
  | "management"
  | "sales"
  | "marketing"
  | "education"
  | "healthcare"
  | "generic";

const CATEGORY_KEYWORDS: Record<Exclude<PhraseCategory, "generic">, string[]> = {
  engineering: [
    "engineer",
    "developer",
    "programmer",
    "software",
    "swe",
    "devops",
    "sre",
    "architect",
  ],
  design: ["designer", "ux", "ui", "product design"],
  management: ["manager", "lead", "director", "head of", "vp", "chief"],
  sales: ["sales", "account executive", "business development", "account manager"],
  marketing: ["marketing", "growth", "seo", "content strategist", "brand"],
  education: ["teacher", "educator", "professor", "instructor", "tutor"],
  healthcare: ["nurse", "physician", "doctor", "healthcare", "clinical", "therapist"],
};

function categorizeJobTitle(jobTitle: string): PhraseCategory {
  const lower = jobTitle.trim().toLowerCase();
  if (!lower) {
    return "generic";
  }
  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS) as [
    Exclude<PhraseCategory, "generic">,
    string[],
  ][]) {
    if (keywords.some((keyword) => lower.includes(keyword))) {
      return category;
    }
  }
  return "generic";
}

const BULLET_EXAMPLES: Record<PhraseCategory, string[]> = {
  engineering: [
    "Designed and shipped a feature that improved [metric] by X%, used by Y customers.",
    "Led the migration from [old system] to [new system], cutting [cost/latency] by X%.",
    "Built CI/CD pipelines that reduced deployment time from X to Y minutes.",
  ],
  design: [
    "Redesigned the onboarding flow, increasing completion rate by X%.",
    "Built a design system adopted across N product teams, cutting handoff time by X%.",
    "Led user research with N participants that directly shaped [feature/decision].",
  ],
  management: [
    "Managed a team of N people, growing team output by X% over Y months.",
    "Set quarterly goals and drove alignment across N cross-functional teams.",
    "Hired and onboarded N team members, cutting time-to-productivity by X%.",
  ],
  sales: [
    "Exceeded quota by X% for N consecutive quarters, generating $Y in new revenue.",
    "Built and managed a pipeline of N accounts, closing $X in annual recurring revenue.",
    "Developed an outbound strategy that increased qualified leads by X%.",
  ],
  marketing: [
    "Launched a campaign that lifted [metric] by X% and generated $Y in pipeline.",
    "Grew organic traffic by X% through a content strategy across N channels.",
    "Managed a $X budget across paid channels, improving ROAS by Y%.",
  ],
  education: [
    "Developed and delivered curriculum for N students, improving assessment scores by X%.",
    "Mentored N students, with Y% going on to [outcome].",
    "Led a school-wide initiative that improved [metric] by X%.",
  ],
  healthcare: [
    "Provided care for an average of N patients per shift, maintaining a X% satisfaction score.",
    "Implemented a new protocol that reduced [metric] by X%.",
    "Trained and mentored N new staff members on [process/system].",
  ],
  generic: [
    "Led a project that resulted in [specific, measurable outcome].",
    "Collaborated across teams to deliver [result] ahead of schedule.",
    "Identified and solved [problem], improving [metric] by X%.",
  ],
};

const SUMMARY_EXAMPLES: Record<PhraseCategory, string[]> = {
  engineering: [
    "Results-driven software engineer with N years of experience building scalable, reliable systems. Known for clean code, cross-team collaboration, and shipping products users actually rely on.",
  ],
  design: [
    "Product designer with N years of experience turning ambiguous problems into simple, well-crafted interfaces. Focused on user research, systems thinking, and measurable outcomes.",
  ],
  management: [
    "People-first engineering/product leader with N years of experience growing teams and shipping ambitious roadmaps. Balances hands-on execution with long-term strategic thinking.",
  ],
  sales: [
    "Quota-exceeding sales professional with N years of experience building pipeline and closing complex deals. Known for consultative selling and long-term client relationships.",
  ],
  marketing: [
    "Growth-focused marketer with N years of experience driving measurable pipeline and brand impact across paid, organic, and lifecycle channels.",
  ],
  education: [
    "Dedicated educator with N years of experience designing curriculum and mentoring students toward measurable outcomes.",
  ],
  healthcare: [
    "Compassionate healthcare professional with N years of experience delivering high-quality patient care in fast-paced clinical settings.",
  ],
  generic: [
    "Motivated professional with N years of experience in [field]. Known for [strength] and a track record of delivering results in fast-paced environments.",
  ],
};

export function getBulletExamples(jobTitle: string): string[] {
  return BULLET_EXAMPLES[categorizeJobTitle(jobTitle)];
}

export function getSummaryExamples(jobTitle: string): string[] {
  return SUMMARY_EXAMPLES[categorizeJobTitle(jobTitle)];
}
