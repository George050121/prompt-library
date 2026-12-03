import { describe, expect, it } from "vitest";

import { crc32, createZip } from "./zip";

// Reads a zip back through its central directory, the way unzip tools do.
function readZip(zip: Uint8Array) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  let offset = view.getUint32(end + 16, true);
  const decoder = new TextDecoder();
  const entries = [];
  for (let index = 0; index < count; index++) {
    expect(view.getUint32(offset, true)).toBe(0x02014b50);
    const madeBy = view.getUint16(offset + 4, true);
    const flags = view.getUint16(offset + 8, true);
    const crc = view.getUint32(offset + 16, true);
    const size = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const attributes = view.getUint32(offset + 38, true);
    const local = view.getUint32(offset + 42, true);
    const name = decoder.decode(
      zip.subarray(offset + 46, offset + 46 + nameLength),
    );
    expect(view.getUint32(local, true)).toBe(0x04034b50);
    const start = local + 30 + view.getUint16(local + 26, true);
    const data = zip.subarray(start, start + size);
    entries.push({
      name,
      madeBy,
      flags,
      crc,
      attributes,
      data: decoder.decode(data),
    });
    expect(crc32(data)).toBe(crc);
    offset += 46 + nameLength;
  }
  return entries;
}

describe("crc32", () => {
  it("matches the standard check value", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });
});

describe("createZip", () => {
  it("stores files and folders with UTF-8 names", () => {
    const zip = createZip(
      [
        { path: "Work/" },
        { path: "Work/Café ☕.md", data: "Bonjour, {{name}}" },
        { path: "notes.txt", data: new TextEncoder().encode("plain") },
      ],
      new Date("2026-11-30T12:34:56Z"),
    );
    const entries = readZip(zip);
    expect(entries.map(({ name, data }) => [name, data])).toEqual([
      ["Work/", ""],
      ["Work/Café ☕.md", "Bonjour, {{name}}"],
      ["notes.txt", "plain"],
    ]);
    // Names are marked UTF-8, and the folder is marked as one.
    expect(entries.every((entry) => entry.flags & 0x0800)).toBe(true);
    expect(entries[0]!.attributes & 0x10).toBe(0x10);
    expect(entries[1]!.attributes & 0x10).toBe(0);
  });

  it("says it was made on Unix, with the usual permissions", () => {
    // So unzip tools take names as they are, rather than as MS-DOS ones.
    const entries = readZip(
      createZip(
        [{ path: "代码审查/" }, { path: "代码审查/SKILL.md", data: "x" }],
        new Date("2026-11-30T12:34:56Z"),
      ),
    );
    expect(entries.map((entry) => entry.madeBy >> 8)).toEqual([3, 3]);
    expect(entries.map((entry) => entry.attributes >>> 16)).toEqual([
      0o040755, 0o100644,
    ]);
  });

  it("dates entries in MS-DOS format", () => {
    const zip = createZip(
      [{ path: "a.md", data: "" }],
      new Date("2026-11-30T12:34:56Z"),
    );
    const view = new DataView(zip.buffer);
    const time = view.getUint16(10, true);
    const date = view.getUint16(12, true);
    expect([time >> 11, (time >> 5) & 0x3f, (time & 0x1f) * 2]).toEqual([
      12, 34, 56,
    ]);
    expect([(date >> 9) + 1980, (date >> 5) & 0xf, date & 0x1f]).toEqual([
      2026, 11, 30,
    ]);
  });

  it("makes an empty zip", () => {
    expect(readZip(createZip([], new Date()))).toEqual([]);
  });
});
