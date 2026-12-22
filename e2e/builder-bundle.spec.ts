import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { expect, test } from "./fixtures/test";

// Spec 0010, AC-3: the description editor (Tiptap, ProseMirror, linkifyjs)
// stays out of the builder's first load. The web server builds before any
// spec runs, so the build's own route stats describe the code under test.
// A file check, not a page: no browser work, and it fails on the build that
// pulls the editor back in, before any number in the baseline moves.
const STATS = ".next/diagnostics/route-bundle-stats.json";
const CHUNKS = ".next/static/chunks";
const BUILDER = "/builder/[resumeId]";
const EDITOR_CODE = /prosemirror|linkifyjs/i;

type RouteStats = { route: string; firstLoadChunkPaths: string[] };

function readChunk(chunk: string) {
  return readFileSync(path.resolve(chunk), "utf8");
}

test("covers AC-3: no first load chunk of the builder carries the editor's code", () => {
  // Arrange
  expect(existsSync(STATS), `${STATS} is missing; run pnpm build first`).toBe(true);
  const stats = JSON.parse(readFileSync(STATS, "utf8")) as RouteStats[];
  const builder = stats.find((entry) => entry.route === BUILDER);
  expect(builder, `${STATS} has no ${BUILDER} route`).toBeDefined();
  expect(builder!.firstLoadChunkPaths.length).toBeGreaterThan(0);

  // Act
  const withEditor = builder!.firstLoadChunkPaths.filter((chunk) =>
    EDITOR_CODE.test(readChunk(chunk)),
  );

  // Assert
  expect(withEditor).toEqual([]);
});

test("covers AC-3: the editor still ships, in chunks of its own", () => {
  // Without this, a renamed library or a stats file listing the wrong paths
  // would let the first test pass on nothing.
  const firstLoad = new Set(
    (JSON.parse(readFileSync(STATS, "utf8")) as RouteStats[])
      .find((entry) => entry.route === BUILDER)!
      .firstLoadChunkPaths.map((chunk) => path.resolve(chunk)),
  );

  const editorChunks = readdirSync(CHUNKS)
    .filter((name) => name.endsWith(".js"))
    .map((name) => path.resolve(CHUNKS, name))
    .filter((chunk) => EDITOR_CODE.test(readFileSync(chunk, "utf8")));

  expect(editorChunks.length).toBeGreaterThan(0);
  expect(editorChunks.filter((chunk) => firstLoad.has(chunk))).toEqual([]);
});
