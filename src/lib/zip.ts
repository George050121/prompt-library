// Writes a .zip file. Files are stored as they are, not compressed: exports
// are text and small, and every unzip tool reads stored files. Names are UTF-8.

export type ZipEntry =
  /** A file. Text is saved as UTF-8. */
  | { path: string; data: string | Uint8Array }
  /** A folder, so empty ones are kept. Its path ends in "/". */
  | { path: `${string}/`; data?: undefined };

const encoder = new TextEncoder();

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** The date and time as MS-DOS stores them, which is what zip uses. */
function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.min(Math.max(date.getUTCFullYear(), 1980), 2107);
  return {
    time:
      (date.getUTCHours() << 11) |
      (date.getUTCMinutes() << 5) |
      Math.floor(date.getUTCSeconds() / 2),
    date:
      ((year - 1980) << 9) |
      ((date.getUTCMonth() + 1) << 5) |
      date.getUTCDate(),
  };
}

// Version 2.0 of the format, which has folders. Bit 11: names are UTF-8.
const VERSION = 20;
const UTF8_NAMES = 0x0800;
const MSDOS_DIRECTORY = 0x10;
// Made on Unix, in the high byte of "version made by". Unzip tools then take
// names as they are, rather than as MS-DOS characters: macOS's unzip ignores
// the UTF-8 flag and garbles a name such as "代码审查" in a zip made on MS-DOS.
const MADE_ON_UNIX = 3 << 8;
// Unix file types and permissions, in the high 16 bits of the attributes,
// which tools read for a zip made on Unix: rw-r--r-- and rwxr-xr-x.
const UNIX_FILE = 0o100644 << 16;
const UNIX_DIRECTORY = 0o040755 << 16;

/** A zip file with these entries, each dated `modified`. */
export function createZip(
  entries: ZipEntry[],
  modified: Date,
): Uint8Array<ArrayBuffer> {
  if (entries.length > 0xffff) {
    throw new Error("A zip file can hold at most 65,535 entries.");
  }
  const { time, date } = dosDateTime(modified);
  const local: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = encoder.encode(entry.path);
    const data =
      entry.data === undefined
        ? new Uint8Array()
        : typeof entry.data === "string"
          ? encoder.encode(entry.data)
          : entry.data;
    const crc = crc32(data);

    const header = new Uint8Array(30 + name.length);
    const h = new DataView(header.buffer);
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, VERSION, true);
    h.setUint16(6, UTF8_NAMES, true);
    h.setUint16(8, 0, true); // stored
    h.setUint16(10, time, true);
    h.setUint16(12, date, true);
    h.setUint32(14, crc, true);
    h.setUint32(18, data.length, true);
    h.setUint32(22, data.length, true);
    h.setUint16(26, name.length, true);
    h.setUint16(28, 0, true);
    header.set(name, 30);

    const record = new Uint8Array(46 + name.length);
    const c = new DataView(record.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, MADE_ON_UNIX | VERSION, true);
    c.setUint16(6, VERSION, true);
    c.setUint16(8, UTF8_NAMES, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, time, true);
    c.setUint16(14, date, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, data.length, true);
    c.setUint32(24, data.length, true);
    c.setUint16(28, name.length, true);
    c.setUint16(30, 0, true); // extra field
    c.setUint16(32, 0, true); // comment
    c.setUint16(34, 0, true); // disk
    c.setUint16(36, 0, true); // internal attributes
    c.setUint32(
      38,
      entry.data === undefined
        ? (UNIX_DIRECTORY | MSDOS_DIRECTORY) >>> 0
        : UNIX_FILE >>> 0,
      true,
    );
    c.setUint32(42, offset, true);
    record.set(name, 46);

    local.push(header, data);
    central.push(record);
    offset += header.length + data.length;
  }

  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  if (offset + centralSize > 0xffffffff) {
    throw new Error("A zip file can be at most 4 GB.");
  }
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, entries.length, true);
  e.setUint16(10, entries.length, true);
  e.setUint32(12, centralSize, true);
  e.setUint32(16, offset, true);

  const zip = new Uint8Array(offset + centralSize + end.length);
  let position = 0;
  for (const part of [...local, ...central, end]) {
    zip.set(part, position);
    position += part.length;
  }
  return zip;
}
