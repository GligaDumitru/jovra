import { describe, expect, it, vi } from "vitest";

import { FLOOR_MS, keyToIdle, typingStats } from "./typing";

// e2e/env loads .env.local into the worker; nothing here needs it.
vi.mock("../../e2e/env", () => ({
  E2E_BASE_URL: "http://localhost:3100",
  E2E_VISUAL_SHARE_ID: "share",
  VISUAL_RESUME_IDS: { minimal: "65a000000000000000000001" },
}));
vi.mock("./lighthouse", () => ({ signIn: vi.fn() }));

// Keys 80 ms apart, like the run.
const keys = (count: number, from = 1000) =>
  Array.from({ length: count }, (_, key) => from + key * 80);

describe("keyToIdle", () => {
  it("counts a key with no entry and no long task at the 16 ms floor", () => {
    expect(keyToIdle([1000], [], [])).toEqual([{ ms: FLOOR_MS, measured: false }]);
  });

  it("times a key by its keydown entry when that is all there is", () => {
    // Entry startTime is the event timeStamp, give or take rounding.
    expect(keyToIdle([1000.5], [{ startTime: 1000, duration: 40 }], [])).toEqual([
      { ms: 39.5, measured: true },
    ]);
  });

  it("charges a long task that runs after the key's paint to that key", () => {
    // The full name case: the entry is under 16 ms (none reported), and the
    // preview render runs as a 70 ms long task 10 ms after the key.
    expect(keyToIdle(keys(2), [], [{ startTime: 1010, duration: 70 }])).toEqual([
      { ms: 80, measured: true },
      { ms: FLOOR_MS, measured: false },
    ]);
  });

  it("takes the later of the entry end and the long task end", () => {
    const [cost] = keyToIdle(
      [1000],
      [{ startTime: 1000, duration: 104 }],
      [
        { startTime: 1002, duration: 60 },
        { startTime: 1062, duration: 50 },
      ],
    );
    expect(cost).toEqual({ ms: 112, measured: true });
  });

  it("charges a long task in the next key's slot to the next key, not this one", () => {
    const costs = keyToIdle(keys(2), [], [{ startTime: 1085, duration: 60 }]);
    expect(costs).toEqual([
      { ms: FLOOR_MS, measured: false },
      { ms: 65, measured: true },
    ]);
  });

  it("charges a long task in full to its slot even when it runs past the next key", () => {
    const costs = keyToIdle(keys(2), [], [{ startTime: 1050, duration: 200 }]);
    expect(costs[0]).toEqual({ ms: 250, measured: true });
    // The second key is reached only through its own entry (input delay).
    expect(costs[1]).toEqual({ ms: FLOOR_MS, measured: false });
  });

  it("ends the last key's slot after the settle time", () => {
    const tasks = [
      { startTime: 1400, duration: 60 },
      { startTime: 1600, duration: 60 },
    ];
    expect(keyToIdle([1000], [], tasks, 500)).toEqual([{ ms: 460, measured: true }]);
  });

  it("uses each entry once and ignores entries before the measured keys", () => {
    const costs = keyToIdle(
      keys(2),
      [
        { startTime: 920, duration: 200 },
        { startTime: 1000, duration: 24 },
        { startTime: 1000, duration: 32 },
      ],
      [],
    );
    expect(costs).toEqual([
      { ms: 24, measured: true },
      { ms: FLOOR_MS, measured: false },
    ]);
  });
});

describe("typingStats", () => {
  const cost = (ms: number, measured = true) => ({ ms, measured });

  it("reports the floor when nothing was measured", () => {
    expect(typingStats(Array.from({ length: 40 }, () => cost(FLOOR_MS, false)))).toEqual({
      medianMs: FLOOR_MS,
      p90Ms: FLOOR_MS,
      maxMs: FLOOR_MS,
      measuredKeys: 0,
    });
  });

  it("takes the nearest rank median and p90 over measured and floored keys", () => {
    // 36 floored keys and 4 slow ones: the median and the p90 (the 36th of
    // 40) stay at the floor, the max shows the slowest.
    const costs = [
      ...Array.from({ length: 36 }, () => cost(FLOOR_MS, false)),
      ...[40, 48, 56, 64.4].map((ms) => cost(ms)),
    ];
    expect(typingStats(costs)).toEqual({ medianMs: 16, p90Ms: 16, maxMs: 64, measuredKeys: 4 });
  });

  it("reads the p90 from the slow tail when every key is measured", () => {
    const costs = Array.from({ length: 40 }, (_, key) => cost(16 + key * 8));
    // Sorted ranks 20 and 36 (1 based): 16 + 19 * 8 and 16 + 35 * 8.
    expect(typingStats(costs)).toEqual({
      medianMs: 168,
      p90Ms: 296,
      maxMs: 328,
      measuredKeys: 40,
    });
  });
});
