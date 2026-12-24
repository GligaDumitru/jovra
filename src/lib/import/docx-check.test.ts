import { readFileSync } from "node:fs";
import path from "node:path";
import { deflateRawSync } from "node:zlib";

import mammoth from "mammoth";
import { describe, expect, it } from "vitest";

import { renderResumeDocx } from "@/lib/docx/render-docx";
import { DOCX_INFLATE_BUDGET, DOCX_MAX_ENTRIES, inspectDocx } from "@/lib/import/docx-check";
import { documentText } from "@/lib/test/translations";
import { defaultPersonalDetails } from "@/lib/validations/resume";

// Builds a zip in memory, with knobs to make each part of it lie.
type TestEntry = {
  name: string;
  data: Buffer;
  method?: number;
  flags?: number;
  // Overrides for what the central directory claims.
  declaredSize?: number;
  compressedSizeDelta?: number;
  localOffsetOverride?: number;
  // Raw bytes stored for the entry, in place of the compressed data.
  raw?: Buffer;
};

type ZipOptions = {
  trailing?: Buffer;
  comment?: string;
  disk?: number;
  entriesOnDiskDelta?: number;
  totalEntriesDelta?: number;
  centralSizeDelta?: number;
  zip64Locator?: boolean;
};

function buildZip(entries: TestEntry[], options: ZipOptions = {}): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const method = entry.method ?? 8;
    const stored = entry.raw ?? (method === 8 ? deflateRawSync(entry.data) : entry.data);
    const name = Buffer.from(entry.name, "utf8");
    const uncompressed = entry.declaredSize ?? entry.data.length;
    const compressed = stored.length + (entry.compressedSizeDelta ?? 0);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(entry.flags ?? 0, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(compressed, 18);
    local.writeUInt32LE(uncompressed, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(entry.flags ?? 0, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(compressed, 20);
    central.writeUInt32LE(uncompressed, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(entry.localOffsetOverride ?? offset, 42);

    locals.push(local, name, stored);
    centrals.push(central, name);
    offset += local.length + name.length + stored.length;
  }

  const centralDir = Buffer.concat(centrals);
  const comment = Buffer.from(options.comment ?? "", "utf8");
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(options.disk ?? 0, 4);
  eocd.writeUInt16LE(options.disk ?? 0, 6);
  eocd.writeUInt16LE(entries.length + (options.entriesOnDiskDelta ?? 0), 8);
  eocd.writeUInt16LE(entries.length + (options.totalEntriesDelta ?? 0), 10);
  eocd.writeUInt32LE(centralDir.length + (options.centralSizeDelta ?? 0), 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(comment.length, 20);

  const locator = Buffer.alloc(options.zip64Locator ? 20 : 0);
  if (options.zip64Locator) {
    locator.writeUInt32LE(0x07064b50, 0);
  }

  return Buffer.concat([
    ...locals,
    centralDir,
    locator,
    eocd,
    comment,
    options.trailing ?? Buffer.alloc(0),
  ]);
}

const DOCUMENT = { name: "word/document.xml", data: Buffer.from("<w:document>Ada</w:document>") };
const CONTENT_TYPES = { name: "[Content_Types].xml", data: Buffer.from("<Types/>") };

function minimalDocx(extra: TestEntry[] = [], options?: ZipOptions) {
  return buildZip([CONTENT_TYPES, DOCUMENT, ...extra], options);
}

describe("inspectDocx", () => {
  it("accepts a valid minimal DOCX", () => {
    expect(inspectDocx(minimalDocx())).toEqual({ ok: true });
  });

  it("accepts stored entries and an archive comment", () => {
    const zip = buildZip([{ ...CONTENT_TYPES, method: 0 }, DOCUMENT], { comment: "made by hand" });
    expect(inspectDocx(zip)).toEqual({ ok: true });
  });

  it("accepts an entry with the data descriptor flag, sizes taken from the directory", () => {
    expect(
      inspectDocx(minimalDocx([{ name: "a.xml", data: Buffer.from("x"), flags: 0x08 }])),
    ).toEqual({ ok: true });
  });

  it("refuses a file that is not a zip", () => {
    expect(inspectDocx(Buffer.from("%PDF-1.7 not a zip at all, but long enough"))).toEqual({
      ok: false,
      reason: "zip_structure",
    });
  });

  it("refuses an empty or tiny buffer", () => {
    expect(inspectDocx(Buffer.alloc(0))).toEqual({ ok: false, reason: "zip_structure" });
    expect(inspectDocx(Buffer.from("PK\x03\x04"))).toEqual({ ok: false, reason: "zip_structure" });
  });

  it("refuses one entry that inflates past the 50 MiB budget", () => {
    const bomb = {
      name: "word/media/bomb.bin",
      data: Buffer.alloc(DOCX_INFLATE_BUDGET + 1),
    };
    expect(inspectDocx(minimalDocx([bomb]))).toEqual({ ok: false, reason: "zip_size" });
  });

  it("refuses an entry that lies small about its size but inflates past the budget", () => {
    const bomb = {
      name: "word/media/bomb.bin",
      data: Buffer.alloc(DOCX_INFLATE_BUDGET + 1),
      declaredSize: 10,
    };
    expect(inspectDocx(minimalDocx([bomb]))).toEqual({ ok: false, reason: "zip_size" });
  });

  it("counts every entry against one shared budget", () => {
    const half = Buffer.alloc(DOCX_INFLATE_BUDGET / 2);
    const zip = minimalDocx([
      { name: "a.bin", data: half },
      { name: "b.bin", data: half },
    ]);
    expect(inspectDocx(zip)).toEqual({ ok: false, reason: "zip_size" });
  });

  it(`refuses more than ${DOCX_MAX_ENTRIES} entries`, () => {
    const many = Array.from({ length: DOCX_MAX_ENTRIES - 1 }, (_, index) => ({
      name: `word/e${index}.xml`,
      data: Buffer.from("x"),
    }));
    expect(inspectDocx(minimalDocx(many))).toEqual({ ok: false, reason: "zip_entries" });
  });

  it(`accepts exactly ${DOCX_MAX_ENTRIES} entries`, () => {
    const many = Array.from({ length: DOCX_MAX_ENTRIES - 2 }, (_, index) => ({
      name: `word/e${index}.xml`,
      data: Buffer.from("x"),
    }));
    expect(inspectDocx(minimalDocx(many))).toEqual({ ok: true });
  });

  it("refuses an unsupported compression method", () => {
    const zip = minimalDocx([{ name: "a.bin", data: Buffer.from("x"), method: 12 }]);
    expect(inspectDocx(zip)).toEqual({ ok: false, reason: "zip_method" });
  });

  it("refuses an encrypted entry", () => {
    const zip = minimalDocx([{ name: "a.bin", data: Buffer.from("x"), flags: 0x01 }]);
    expect(inspectDocx(zip)).toEqual({ ok: false, reason: "zip_encrypted" });
  });

  it("refuses trailing bytes after the end record", () => {
    expect(inspectDocx(minimalDocx([], { trailing: Buffer.from("junk") }))).toEqual({
      ok: false,
      reason: "zip_structure",
    });
  });

  it("refuses duplicate entry names", () => {
    const zip = buildZip([CONTENT_TYPES, DOCUMENT, DOCUMENT]);
    expect(inspectDocx(zip)).toEqual({ ok: false, reason: "zip_structure" });
  });

  it("refuses a declared size that does not match the inflated size", () => {
    const zip = minimalDocx([{ name: "a.xml", data: Buffer.from("hello world"), declaredSize: 5 }]);
    expect(inspectDocx(zip)).toEqual({ ok: false, reason: "zip_structure" });
  });

  it("refuses a declared size larger than the data", () => {
    const zip = minimalDocx([{ name: "a.xml", data: Buffer.from("hi"), declaredSize: 500 }]);
    expect(inspectDocx(zip)).toEqual({ ok: false, reason: "zip_structure" });
  });

  it("refuses a zip with no word/document.xml", () => {
    expect(inspectDocx(buildZip([CONTENT_TYPES]))).toEqual({
      ok: false,
      reason: "zip_missing_document",
    });
  });

  it("refuses a multi disk archive", () => {
    expect(inspectDocx(minimalDocx([], { disk: 1 }))).toEqual({
      ok: false,
      reason: "zip_structure",
    });
  });

  it("refuses ZIP64", () => {
    expect(inspectDocx(minimalDocx([], { zip64Locator: true }))).toEqual({
      ok: false,
      reason: "zip_structure",
    });
  });

  it("refuses an entry whose offset points past the central directory", () => {
    const zip = minimalDocx([
      { name: "a.xml", data: Buffer.from("x"), localOffsetOverride: 9_999 },
    ]);
    expect(inspectDocx(zip)).toEqual({ ok: false, reason: "zip_structure" });
  });

  // covers: AC-3 (bounds checked reads: a lying offset is a refusal, never a crash)
  it("refuses an entry offset far past the end of the file", () => {
    const zip = minimalDocx([
      { name: "a.xml", data: Buffer.from("x"), localOffsetOverride: 0x7fff_fff0 },
    ]);
    expect(inspectDocx(zip)).toEqual({ ok: false, reason: "zip_structure" });
  });

  // covers: AC-3 (a local header signature at the very end leaves no room for
  // its fields; the read refuses rather than going out of range)
  it("refuses an entry pointing at a local header signature in the last four bytes", () => {
    const comment = "PK\x03\x04";
    const length = minimalDocx([{ name: "a.xml", data: Buffer.from("x") }], { comment }).length;
    const zip = minimalDocx(
      [{ name: "a.xml", data: Buffer.from("x"), localOffsetOverride: length - 4 }],
      { comment },
    );
    expect(zip.readUInt32LE(length - 4)).toBe(0x04034b50);
    expect(inspectDocx(zip)).toEqual({ ok: false, reason: "zip_structure" });
  });

  // covers: AC-3 (the local header at each entry's offset must be PK\x03\x04)
  it("refuses an entry offset that does not point at a local header", () => {
    const zip = minimalDocx([{ name: "a.xml", data: Buffer.from("x"), localOffsetOverride: 1 }]);
    expect(inspectDocx(zip)).toEqual({ ok: false, reason: "zip_structure" });
  });

  // covers: AC-3 (no ZIP64, even without its locator)
  it("refuses ZIP64 size markers in a central record", () => {
    const zip = minimalDocx([{ name: "a.xml", data: Buffer.from("x"), declaredSize: 0xffff_ffff }]);
    expect(inspectDocx(zip)).toEqual({ ok: false, reason: "zip_structure" });
  });

  it("refuses an entry count of 0xffff, the ZIP64 marker", () => {
    const zip = minimalDocx([], { entriesOnDiskDelta: 0xffff - 2, totalEntriesDelta: 0xffff - 2 });
    expect(inspectDocx(zip)).toEqual({ ok: false, reason: "zip_structure" });
  });

  it("refuses a file that starts like a zip but has no end record", () => {
    const zip = Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), Buffer.alloc(100, 0x20)]);
    expect(inspectDocx(zip)).toEqual({ ok: false, reason: "zip_structure" });
  });

  // covers: AC-3 (at most 1,000 entries, counted while reading, not taken from the record)
  it(`refuses a directory holding more records than the ${DOCX_MAX_ENTRIES} its end record claims`, () => {
    const extra = Array.from({ length: DOCX_MAX_ENTRIES - 1 }, (_, i) => ({
      name: `e${i}.xml`,
      data: Buffer.from("x"),
    }));
    // 1,001 records in the directory, but the end record says 1,000.
    const zip = minimalDocx(extra, { entriesOnDiskDelta: -1, totalEntriesDelta: -1 });
    expect(inspectDocx(zip)).toEqual({ ok: false, reason: "zip_entries" });
  });

  it("refuses a central record with a broken signature", () => {
    const zip = minimalDocx();
    const centralStart = zip.readUInt32LE(zip.length - 22 + 16);
    zip.writeUInt32LE(0x1234_5678, centralStart);
    expect(inspectDocx(zip)).toEqual({ ok: false, reason: "zip_structure" });
  });

  it("refuses a central record whose name runs past the end record", () => {
    const zip = minimalDocx();
    const centralStart = zip.readUInt32LE(zip.length - 22 + 16);
    zip.writeUInt16LE(0xffff, centralStart + 28);
    expect(inspectDocx(zip)).toEqual({ ok: false, reason: "zip_structure" });
  });

  // covers: AC-3 (the budget is measured: with nothing left, even one byte is refused)
  it("refuses an entry that inflates to one byte once the budget is used up", () => {
    const used = CONTENT_TYPES.data.length + DOCUMENT.data.length;
    const zip = minimalDocx([
      { name: "big.bin", data: Buffer.alloc(DOCX_INFLATE_BUDGET - used) },
      { name: "liar.xml", data: Buffer.from("x"), declaredSize: 0 },
    ]);
    expect(inspectDocx(zip)).toEqual({ ok: false, reason: "zip_size" });
  });

  it("refuses an entry whose data runs into the central directory", () => {
    const zip = minimalDocx([{ name: "a.xml", data: Buffer.from("x"), compressedSizeDelta: 40 }]);
    expect(inspectDocx(zip)).toEqual({ ok: false, reason: "zip_structure" });
  });

  it("refuses a stored entry whose two sizes differ", () => {
    const zip = minimalDocx([
      { name: "a.xml", data: Buffer.from("hello"), method: 0, declaredSize: 4 },
    ]);
    expect(inspectDocx(zip)).toEqual({ ok: false, reason: "zip_structure" });
  });

  it("refuses mismatched entry counts", () => {
    expect(inspectDocx(minimalDocx([], { entriesOnDiskDelta: 1 }))).toEqual({
      ok: false,
      reason: "zip_structure",
    });
    expect(inspectDocx(minimalDocx([], { entriesOnDiskDelta: -1, totalEntriesDelta: -1 }))).toEqual(
      { ok: false, reason: "zip_structure" },
    );
  });

  it("refuses a central directory that does not end where the end record begins", () => {
    expect(inspectDocx(minimalDocx([], { centralSizeDelta: -4 }))).toEqual({
      ok: false,
      reason: "zip_structure",
    });
  });

  it("refuses deflate data that is not valid", () => {
    const zip = minimalDocx([
      { name: "a.xml", data: Buffer.from("xxxx"), raw: Buffer.from([0xff, 0xff, 0xff, 0xff]) },
    ]);
    expect(inspectDocx(zip)).toEqual({ ok: false, reason: "zip_structure" });
  });
});

// Files written by real producers, not by the test's own zip writer: the
// reader is strict, so a false refusal of a common producer would block
// real people. covers: AC-3 (a real DOCX passes, and mammoth still reads it)
describe("inspectDocx on real DOCX files", () => {
  it("accepts a DOCX written by macOS textutil", async () => {
    // Made with `textutil -convert docx` from a short HTML resume.
    const buffer = readFileSync(path.join(__dirname, "fixtures", "textutil-resume.docx"));

    expect(inspectDocx(buffer)).toEqual({ ok: true });
    const { value } = await mammoth.extractRawText({ buffer });
    expect(value).toContain("Ada Fixture");
  });

  it("accepts a resume exported by Jovra's own DOCX export", async () => {
    const buffer = await renderResumeDocx({
      personalDetails: { ...defaultPersonalDetails, fullName: "Ada Roundtrip", email: "a@b.com" },
      links: [{ id: "1", label: "Site", url: "https://example.com", type: "portfolio" }],
      employment: [
        {
          id: "1",
          company: "Acme",
          title: "Engineer",
          location: "Remote",
          startDate: "2020-01",
          endDate: "",
          current: true,
          description: "<ul><li>Shipped things</li></ul>",
        },
      ],
      education: [],
      skills: [{ id: "1", name: "TypeScript", level: null }],
      languages: [],
      customSections: [],
      sectionOrder: [],
      dateFormat: "iso",
      document: documentText("en"),
    });

    expect(inspectDocx(buffer)).toEqual({ ok: true });
    const { value } = await mammoth.extractRawText({ buffer });
    expect(value).toContain("Ada Roundtrip");
  });
});
