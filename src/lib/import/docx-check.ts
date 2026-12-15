import "server-only";

import { inflateRawSync } from "node:zlib";

import type { DocxRejectReason } from "@/lib/auth/security-log";

// A DOCX is a zip. mammoth (through JSZip) unzips it with no size bound, so
// a small file can expand to gigabytes in memory. This reads the zip
// structure itself, with Node's zlib only, and refuses anything unusual
// before mammoth sees it. Spec 0005, AC-3.

export const DOCX_MAX_ENTRIES = 1_000;
// 50 MiB of inflated data across all entries, measured, not taken from the
// headers.
export const DOCX_INFLATE_BUDGET = 52_428_800;

const LOCAL_HEADER_SIG = 0x04034b50;
const CENTRAL_HEADER_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;
const ZIP64_LOCATOR_SIG = 0x07064b50;
const EOCD_SIZE = 22;
const ZIP64_LOCATOR_SIZE = 20;
const MAX_COMMENT = 65_535;
const CENTRAL_HEADER_SIZE = 46;
const LOCAL_HEADER_SIZE = 30;
const FLAG_ENCRYPTED = 0x0001;
const METHOD_STORED = 0;
const METHOD_DEFLATE = 8;

export type DocxCheckResult = { ok: true } | { ok: false; reason: DocxRejectReason };

class Refusal extends Error {
  constructor(readonly reason: DocxRejectReason) {
    super(reason);
  }
}

// Every read is bounds checked, so a lying offset ends in a refusal, never
// an out of range read or a loop.
function u16(buffer: Buffer, offset: number): number {
  if (!Number.isInteger(offset) || offset < 0 || offset + 2 > buffer.length) {
    throw new Refusal("zip_structure");
  }
  return buffer.readUInt16LE(offset);
}

function u32(buffer: Buffer, offset: number): number {
  if (!Number.isInteger(offset) || offset < 0 || offset + 4 > buffer.length) {
    throw new Refusal("zip_structure");
  }
  return buffer.readUInt32LE(offset);
}

function findEndOfCentralDirectory(buffer: Buffer): number {
  const lowest = Math.max(0, buffer.length - EOCD_SIZE - MAX_COMMENT);
  // Scanning backwards, the first hit is the last match in the file.
  for (let offset = buffer.length - EOCD_SIZE; offset >= lowest; offset -= 1) {
    if (buffer.readUInt32LE(offset) === EOCD_SIG) {
      return offset;
    }
  }
  throw new Refusal("zip_structure");
}

type Entry = {
  name: string;
  flags: number;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localOffset: number;
};

function readCentralDirectory(buffer: Buffer): { entries: Entry[]; centralStart: number } {
  if (buffer.length < EOCD_SIZE + 4 || u32(buffer, 0) !== LOCAL_HEADER_SIG) {
    throw new Refusal("zip_structure");
  }

  const eocd = findEndOfCentralDirectory(buffer);
  const commentLength = u16(buffer, eocd + 20);
  // No trailing data: the record's comment must end at the last byte.
  if (eocd + EOCD_SIZE + commentLength !== buffer.length) {
    throw new Refusal("zip_structure");
  }
  // No ZIP64 (its locator sits right before the record).
  if (eocd >= ZIP64_LOCATOR_SIZE && u32(buffer, eocd - ZIP64_LOCATOR_SIZE) === ZIP64_LOCATOR_SIG) {
    throw new Refusal("zip_structure");
  }

  const diskNumber = u16(buffer, eocd + 4);
  const centralDisk = u16(buffer, eocd + 6);
  const entriesOnDisk = u16(buffer, eocd + 8);
  const totalEntries = u16(buffer, eocd + 10);
  const centralSize = u32(buffer, eocd + 12);
  const centralStart = u32(buffer, eocd + 16);

  if (diskNumber !== 0 || centralDisk !== 0) {
    throw new Refusal("zip_structure");
  }
  if (totalEntries === 0xffff || centralSize === 0xffffffff || centralStart === 0xffffffff) {
    throw new Refusal("zip_structure");
  }
  if (entriesOnDisk !== totalEntries) {
    throw new Refusal("zip_structure");
  }
  if (totalEntries > DOCX_MAX_ENTRIES) {
    throw new Refusal("zip_entries");
  }
  if (centralStart + centralSize !== eocd) {
    throw new Refusal("zip_structure");
  }

  const entries: Entry[] = [];
  let offset = centralStart;
  while (offset < eocd) {
    if (entries.length >= DOCX_MAX_ENTRIES) {
      throw new Refusal("zip_entries");
    }
    if (u32(buffer, offset) !== CENTRAL_HEADER_SIG) {
      throw new Refusal("zip_structure");
    }
    const nameLength = u16(buffer, offset + 28);
    const extraLength = u16(buffer, offset + 30);
    const entryCommentLength = u16(buffer, offset + 32);
    const nameStart = offset + CENTRAL_HEADER_SIZE;
    if (nameStart + nameLength > eocd) {
      throw new Refusal("zip_structure");
    }
    entries.push({
      flags: u16(buffer, offset + 8),
      method: u16(buffer, offset + 10),
      compressedSize: u32(buffer, offset + 20),
      uncompressedSize: u32(buffer, offset + 24),
      localOffset: u32(buffer, offset + 42),
      name: buffer.toString("utf8", nameStart, nameStart + nameLength),
    });
    offset = nameStart + nameLength + extraLength + entryCommentLength;
  }

  // The directory must end exactly where the record begins, and hold
  // exactly the number of entries the record claims.
  if (offset !== eocd || entries.length !== totalEntries) {
    throw new Refusal("zip_structure");
  }
  return { entries, centralStart };
}

function entryData(buffer: Buffer, entry: Entry, centralStart: number): Buffer {
  if (
    entry.compressedSize === 0xffffffff ||
    entry.uncompressedSize === 0xffffffff ||
    entry.localOffset === 0xffffffff
  ) {
    throw new Refusal("zip_structure");
  }
  if (u32(buffer, entry.localOffset) !== LOCAL_HEADER_SIG) {
    throw new Refusal("zip_structure");
  }
  const nameLength = u16(buffer, entry.localOffset + 26);
  const extraLength = u16(buffer, entry.localOffset + 28);
  const dataStart = entry.localOffset + LOCAL_HEADER_SIZE + nameLength + extraLength;
  // Sizes come from the central directory, so the data descriptor flag
  // (bit 3) needs no special handling.
  if (dataStart + entry.compressedSize > centralStart) {
    throw new Refusal("zip_structure");
  }
  return buffer.subarray(dataStart, dataStart + entry.compressedSize);
}

function inspect(buffer: Buffer): void {
  const { entries, centralStart } = readCentralDirectory(buffer);

  const names = new Set<string>();
  for (const entry of entries) {
    if (names.has(entry.name)) {
      throw new Refusal("zip_structure");
    }
    names.add(entry.name);
    if (entry.flags & FLAG_ENCRYPTED) {
      throw new Refusal("zip_encrypted");
    }
    if (entry.method !== METHOD_STORED && entry.method !== METHOD_DEFLATE) {
      throw new Refusal("zip_method");
    }
    if (entry.method === METHOD_STORED && entry.compressedSize !== entry.uncompressedSize) {
      throw new Refusal("zip_structure");
    }
  }
  if (!names.has("word/document.xml")) {
    throw new Refusal("zip_missing_document");
  }

  // Overlapping entries need no rule of their own: every entry's output
  // counts against this one budget, so shared data cannot multiply past it.
  let remaining = DOCX_INFLATE_BUDGET;
  for (const entry of entries) {
    const data = entryData(buffer, entry, centralStart);
    if (entry.uncompressedSize > remaining) {
      throw new Refusal("zip_size");
    }
    let inflatedLength: number;
    if (entry.method === METHOD_STORED) {
      inflatedLength = data.length;
    } else {
      try {
        // maxOutputLength must be at least 1; the length check below still
        // holds the budget when nothing is left.
        inflatedLength = inflateRawSync(data, { maxOutputLength: Math.max(remaining, 1) }).length;
      } catch (error) {
        if ((error as { code?: string }).code === "ERR_BUFFER_TOO_LARGE") {
          throw new Refusal("zip_size");
        }
        throw new Refusal("zip_structure");
      }
    }
    if (inflatedLength > remaining) {
      throw new Refusal("zip_size");
    }
    if (inflatedLength !== entry.uncompressedSize) {
      throw new Refusal("zip_structure");
    }
    remaining -= inflatedLength;
  }
}

// Runs before mammoth. Blocks the event loop for up to a few hundred
// milliseconds on a worst case file within the budget, which spec 0005
// accepts.
export function inspectDocx(buffer: Buffer): DocxCheckResult {
  try {
    inspect(buffer);
    return { ok: true };
  } catch (error) {
    if (error instanceof Refusal) {
      return { ok: false, reason: error.reason };
    }
    return { ok: false, reason: "zip_structure" };
  }
}
