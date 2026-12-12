import type {
  CustomSectionInput,
  EducationEntryInput,
  EmploymentEntryInput,
  LanguageEntryInput,
  LinkEntryInput,
  PersonalDetailsInput,
  SkillEntryInput,
} from "../../src/lib/validations/resume";

type VisualResumeContent = {
  personalDetails: PersonalDetailsInput;
  links: LinkEntryInput[];
  employment: EmploymentEntryInput[];
  education: EducationEntryInput[];
  skills: SkillEntryInput[];
  skillsShowLevel: boolean;
  languages: LanguageEntryInput[];
  languagesShowLevel: boolean;
  customSections: CustomSectionInput[];
  sectionOrder: string[];
};

export const VISUAL_RESUME_DATE = new Date("2026-01-15T09:00:00Z");

// Every section filled, so each template renders every block it knows how
// to draw. No photo: that would need a real blob asset. Changing anything
// here changes all the reference screenshots.
export const VISUAL_RESUME_CONTENT: VisualResumeContent = {
  personalDetails: {
    fullName: "Alex Morgan",
    headline: "Senior Product Engineer",
    email: "alex.morgan@example.com",
    phone: "+49 30 5550 0142",
    phoneCountry: "DE",
    location: "Berlin, Germany",
    summary:
      "Product engineer with ten years of experience building tools people use every day. Comfortable from data model to interface, with a focus on speed, clarity and careful releases.",
    locale: "DE",
    dateOfBirth: "1990-04-12",
    showDateOfBirth: true,
    maritalStatus: "Single",
    showMaritalStatus: true,
    nationality: "German",
    photo: null,
    showPhoto: false,
  },
  links: [
    {
      id: "visual-link-1",
      label: "LinkedIn",
      url: "https://linkedin.com/in/example",
      type: "linkedin",
    },
    { id: "visual-link-2", label: "Portfolio", url: "https://example.com", type: "portfolio" },
  ],
  employment: [
    {
      id: "visual-job-1",
      company: "Northwind Software",
      title: "Senior Product Engineer",
      location: "Berlin",
      startDate: "2021-03",
      endDate: "",
      current: true,
      description:
        "<ul><li>Led the rebuild of the billing area, cutting support tickets by 40%.</li><li>Introduced <strong>release checks</strong> that caught regressions before customers did.</li><li>Mentored four engineers through their first production launches.</li></ul>",
    },
    {
      id: "visual-job-2",
      company: "Contoso Labs",
      title: "Full Stack Developer",
      location: "Hamburg",
      startDate: "2016-09",
      endDate: "2021-02",
      current: false,
      description:
        "<p>Built the reporting product from first sketch to general availability.</p><ul><li>Designed an export service handling 20,000 documents a day.</li><li>Reduced page load time from 4.1 to 1.3 seconds.</li></ul>",
    },
  ],
  education: [
    {
      id: "visual-school-1",
      school: "Technical University of Berlin",
      degree: "Master of Science",
      field: "Computer Science",
      startDate: "2014-10",
      endDate: "2016-08",
      current: false,
      description: "<p>Thesis on layout engines for paged documents.</p>",
    },
    {
      id: "visual-school-2",
      school: "University of Hamburg",
      degree: "Bachelor of Science",
      field: "Informatics",
      startDate: "2011-10",
      endDate: "2014-09",
      current: false,
      description: "",
    },
  ],
  skills: [
    { id: "visual-skill-1", name: "TypeScript", level: 5 },
    { id: "visual-skill-2", name: "React", level: 5 },
    { id: "visual-skill-3", name: "Node.js", level: 4 },
    { id: "visual-skill-4", name: "MongoDB", level: 3 },
    { id: "visual-skill-5", name: "Accessibility", level: 4 },
  ],
  skillsShowLevel: true,
  languages: [
    { id: "visual-language-1", name: "German", level: 5 },
    { id: "visual-language-2", name: "English", level: 4 },
    { id: "visual-language-3", name: "French", level: 2 },
  ],
  languagesShowLevel: true,
  customSections: [
    {
      id: "visual-custom-1",
      title: "Volunteering",
      items: [
        {
          id: "visual-custom-item-1",
          heading: "Code Club Mentor",
          subheading: "Berlin Public Library",
          dateRange: "2019 to 2023",
          description: "<p>Taught weekly programming sessions for teenagers.</p>",
        },
      ],
    },
  ],
  sectionOrder: ["employment", "education", "skills", "languages", "custom:visual-custom-1"],
};
