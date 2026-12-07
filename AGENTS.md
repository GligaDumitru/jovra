<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Coding Rules & Architecture Boundaries

Read this before making changes. Everything below lives outside the
`nextjs-agent-rules` markers on purpose: `next dev` rewrites that block in place
and would otherwise clobber these rules.

## Core Principles

- **KISS** — prefer simple solutions over clever ones.
- **DRY** — extract common patterns, but not prematurely.
- **YAGNI** — don't add features until they're needed.
- **SRP** — each change, function, or module does one thing.
- **Strong typing** — concrete types over escape hatches (`any`, `unknown` casts,
  `as` assertions, non-null `!`). An escape hatch is a justified decision, not a
  default.

## Change Discipline

- Minimal, focused changes. No unrequested "improvements".
- Avoid broad refactors unless they fix a real bug.
- Before commit: `pnpm lint`, `pnpm format:check`, `pnpm test`.
- Test real logic. Skip trivial code (getters, re-exports, type-only modules).

## Testing Expectations

- Unit and component tests are **colocated** with their source as
  `*.test.ts` / `*.test.tsx` — not in a central `tests/` tree. Runner is vitest
  (`pnpm test`).
- End-to-end tests live in `e2e/` and run under Playwright (`pnpm test:e2e`).
- Bug fixes: add a test that reproduces the bug and fails first, fix the code
  without editing that test, then re-run to confirm it passes.
- Mock at boundaries (network, DB, I/O), never internal logic.

## UI Work

All UI work follows `.claude/skills/project-ui-rules`, which overrides generic
shadcn and Tailwind habits where they disagree. Read it before touching any page,
component, layout, or styling. After building a new page or component, run the
`shadcn-component-review` skill and fix what it flags.

This project is `base-maia` style on `@base-ui/react` primitives — **not Radix**,
so there is no `asChild` or `Slot`.

## Security Hygiene

- No secrets in code, logs, error messages, or API responses.
- Never read `.env` files or environment variable values; deny rules in
  `.claude/settings.json` enforce this.
- Validate input at trust boundaries. Check authorization where required.

## Quest Orchestration

This repository uses `/quest` for multi-agent feature development:

```
/quest "Add a new feature"
```

Role models and per-role reasoning effort come from `.ai/allowlist.json`
`models` / `effort`. That block is only the **default**: at startup the chooser
writes `.quest/<id>/orchestration.json`, and every role dispatch reads the
per-quest file, so editing the allowlist never rewrites an in-flight run.

### Execution Discipline

- Follow the full gate sequence: routing, plan, plan review, arbiter,
  walkthrough, explicit approval, build, code review, fixes.
- **Do not edit project or source files before Build gate approval.**
- If implementation starts early, stop, disclose it, and return to the gates.
- Work on a feature branch, never `main`.

### Write Boundaries Are Not Enforced

The `role_permissions` globs in `.ai/allowlist.json` are agent instructions, not
enforcement — the shipped `enforce-allowlist.sh` hook is not registered, and
neither `--add-dir` nor bypass permission mode acts as a write boundary. The real
guards are the human approval gates and git. Respect the globs anyway.

## PR Review Gate

- Always use feature branches and draft PRs.
- Before merge, post an explicit review comment on the PR.
- Merge only after filtering low-value nits, judging through readability first,
  then KISS, YAGNI, SRP, DRY.
- Prefer simple and robust over complex and elegant.
- Keep tests high quality. Avoid mocking hell.

## Skills Discovery

Check for available skills before starting a task:

1. `.skills/SKILLS.md`
2. `.claude/skills/`
3. `.agents/skills/`

Repo-local skill definitions are authoritative. Preloaded or session-provided
skill lists are hints, not source of truth. If they disagree, report the mismatch
and follow the repo-local definition.

## Where to Learn More

| Topic                      | Location                                                               |
| -------------------------- | ---------------------------------------------------------------------- |
| UI rules (binding)         | `.claude/skills/project-ui-rules`                                      |
| Comment conventions        | `CLAUDE.md`                                                            |
| Quest orchestration        | `.ai/quest.md`                                                         |
| Quest setup and transports | `docs/guides/quest_setup.md`                                           |
| Skills directory           | `.skills/SKILLS.md`                                                    |
| Design system              | `docs/design-system.md`                                                |
| base-maia migration plan   | `docs/base-maia-migration.md`                                          |
| UX standards and review    | `.skills/ux-context/resources/ux-guidebook.md`, `/ux-review` to invoke |
