# Jovra

A resume/cover-letter builder — a from-scratch rebuild of an older CVBuilder project on a modern, $0-budget stack. Portfolio project.

## Stack

Next.js (App Router) + TypeScript, Tailwind + shadcn/ui, MongoDB Atlas (Mongoose), Zod, Vitest + Supertest.

## Getting started

```bash
pnpm install
cp .env.example .env.local   # fill in MONGODB_URI
pnpm dev
```

```bash
pnpm lint    # eslint
pnpm test    # vitest
pnpm build   # production build
```
