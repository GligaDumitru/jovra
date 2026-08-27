// Vitest runs in plain Node, not the Next.js bundler that enforces
// "server-only" imports at build time — stub it out so unit tests can
// still exercise server-only modules directly.
export {};
