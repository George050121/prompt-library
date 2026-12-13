// Keeps the TLS check on the app's database connection strict (PRO-63).
//
// Neon's DATABASE_URL asks for `sslmode=require` (followed by
// `channel_binding=require`). pg 8 reads `prefer`, `require` and `verify-ca`
// as `verify-full`: it encrypts and checks the server's certificate and host
// name. It also warns, once per process, that pg 9 will give them libpq's
// meanings, under which `require` encrypts without checking the certificate.
// Spelling out `verify-full` keeps today's check through that upgrade and
// stops the warning.
//
// Only the app's connection (src/lib/db.ts) goes through this. Migrations run
// in Prisma's own engine, which doesn't use pg and doesn't support
// `verify-full` (scripts/vercel-build.ts).

/** The modes pg 8 reads as `verify-full`. */
const VERIFY_FULL_ALIASES = new Set(["prefer", "require", "verify-ca"]);

/**
 * The connection string with its `sslmode` spelled `verify-full` when pg 8
 * reads it as an alias of `verify-full`, so pg connects exactly as before.
 * The string is left alone when it opts into libpq's meanings with
 * `uselibpqcompat=true`, when pg reads no options from it, and whenever pg
 * would read anything but `sslmode` differently from the new string.
 */
export function withVerifyFull(connectionString: string): string {
  const before = readAsPg(connectionString);
  if (!before) return connectionString;
  const mode = before.options.get("sslmode");
  if (
    before.options.get("uselibpqcompat") === "true" ||
    mode === undefined ||
    !VERIFY_FULL_ALIASES.has(mode)
  ) {
    return connectionString;
  }

  const pinned = spellVerifyFull(connectionString);
  const after = readAsPg(pinned);
  const expected = new Map(before.options).set("sslmode", "verify-full");
  const same =
    after !== null &&
    after.rest === before.rest &&
    after.options.size === expected.size &&
    [...expected].every(([name, value]) => after.options.get(name) === value);
  return same ? pinned : connectionString;
}

/**
 * What pg 8 reads from a connection string: its options, with the last of a
 * repeated one winning, and the rest of the URL. Null where pg reads no
 * options (a socket path) or would throw. The steps are those of parse() in
 * pg-connection-string 2, which pg 8 uses.
 */
function readAsPg(connectionString: string) {
  if (connectionString.startsWith("/")) return null;
  try {
    const text = needsEncoding(connectionString)
      ? encodeLikePg(connectionString)
      : connectionString;
    let url: URL;
    try {
      url = new URL(text, "postgres://base");
    } catch {
      // pg retries an empty host ("user@/db") with a stand-in.
      url = new URL(text.replace("@/", "@___DUMMY___/"), "postgres://base");
    }
    const options = new Map(url.searchParams);
    url.search = "";
    return { options, rest: url.href };
  } catch {
    return null;
  }
}

/** Whether pg encodes the string before parsing it: it has a space or a malformed percent escape. */
function needsEncoding(text: string) {
  return / |%[^a-f0-9]|%[a-f0-9][^a-f0-9]/i.test(text);
}

/** pg's encoding: encodeURI, then undoing it for "%" and two decimal digits. */
function encodeLikePg(text: string) {
  return encodeURI(text).replace(/%25(\d\d)/g, "%$1");
}

/**
 * Rewrites every option pg reads as `sslmode` to `sslmode=verify-full`,
 * keeping the rest of the string byte for byte. Names are read as pg reads
 * them: after pg's encoding when it applies, otherwise with tabs and newlines
 * dropped as the URL parser drops them; percent escapes decoded; and a
 * leading "?" kept.
 */
function spellVerifyFull(connectionString: string): string {
  const encoded = needsEncoding(connectionString);
  const queryStart = connectionString.indexOf("?");
  const fragmentStart = connectionString.indexOf("#", queryStart);
  const queryEnd =
    fragmentStart === -1 ? connectionString.length : fragmentStart;
  const options = connectionString
    .slice(queryStart + 1, queryEnd)
    .split("&")
    .map((option) => {
      const asRead = encoded
        ? encodeLikePg(option)
        : option.replace(/[\t\n\r]/g, "");
      // The leading "&" stops URLSearchParams from dropping a leading "?".
      const params = new URLSearchParams(`&${asRead}`);
      return params.has("sslmode") ? "sslmode=verify-full" : option;
    });
  return (
    connectionString.slice(0, queryStart + 1) +
    options.join("&") +
    connectionString.slice(queryEnd)
  );
}
