import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Not automatic under Vitest without `test.globals: true` (this project
// imports describe/it/expect explicitly instead) — without this, a
// component rendered by one test stays in the DOM for the next one in the
// same file, and `screen.getByRole` starts matching multiple elements.
afterEach(() => {
  cleanup();
});
