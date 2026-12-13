// @vitest-environment node
import pg from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";

import { withVerifyFull } from "./database-url";

const NEON =
  "postgresql://neondb_owner:pa%24%24w0rd@ep-cool-name-a1b2c3-pooler.us-east-2.aws.neon.tech/neondb";

/** Everything pg would connect with, without connecting. */
function connectionSettings(connectionString: string) {
  // pg's types leave out connectionParameters, which is what Client connects
  // with. Its password isn't enumerable, so copy it explicitly.
  const client = new pg.Client({ connectionString }) as unknown as {
    connectionParameters: { password?: string };
  };
  const settings = client.connectionParameters;
  return { ...settings, password: settings.password };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("withVerifyFull", () => {
  it("spells out verify-full for Neon's address, and keeps the rest", () => {
    expect(
      withVerifyFull(`${NEON}?sslmode=require&channel_binding=require`),
    ).toBe(`${NEON}?sslmode=verify-full&channel_binding=require`);
  });

  it.each(["prefer", "require", "verify-ca"])(
    "spells out verify-full for sslmode=%s",
    (mode) => {
      expect(withVerifyFull(`${NEON}?sslmode=${mode}`)).toBe(
        `${NEON}?sslmode=verify-full`,
      );
    },
  );

  it("finds sslmode wherever it is among the options", () => {
    expect(
      withVerifyFull(
        `${NEON}?channel_binding=require&sslmode=require&connect_timeout=10`,
      ),
    ).toBe(
      `${NEON}?channel_binding=require&sslmode=verify-full&connect_timeout=10`,
    );
  });

  it("spells out each sslmode when one is repeated", () => {
    expect(withVerifyFull(`${NEON}?sslmode=prefer&sslmode=require`)).toBe(
      `${NEON}?sslmode=verify-full&sslmode=verify-full`,
    );
  });

  it("decodes option names as pg does", () => {
    expect(withVerifyFull(`${NEON}?ssl%6Dode=require`)).toBe(
      `${NEON}?sslmode=verify-full`,
    );
  });

  it("reads past the tabs and newlines pg ignores, like a pasted newline", () => {
    expect(withVerifyFull(`${NEON}?sslmode=require\n`)).toBe(
      `${NEON}?sslmode=verify-full`,
    );
    expect(
      withVerifyFull(`${NEON}?sslmode=require&channel_binding=require\r\n`),
    ).toBe(`${NEON}?sslmode=verify-full&channel_binding=require\r\n`);
    expect(withVerifyFull(`${NEON}?ssl\tmode=require`)).toBe(
      `${NEON}?sslmode=verify-full`,
    );
  });

  it("handles an address pg encodes first, one with a space", () => {
    expect(
      withVerifyFull("postgresql://u:p w@db.example.com/app?sslmode=require"),
    ).toBe("postgresql://u:p w@db.example.com/app?sslmode=verify-full");
    // After encoding, pg keeps the tab, so this option isn't sslmode.
    expect(
      withVerifyFull(
        "postgresql://u:p w@db.example.com/app?ssl\tmode=disable&sslmode=require",
      ),
    ).toBe(
      "postgresql://u:p w@db.example.com/app?ssl\tmode=disable&sslmode=verify-full",
    );
  });

  it("changes only the options, not a password that looks like one", () => {
    expect(
      withVerifyFull(
        "postgresql://u:x&sslmode=require&y@db.example.com/app?sslmode=require",
      ),
    ).toBe(
      "postgresql://u:x&sslmode=require&y@db.example.com/app?sslmode=verify-full",
    );
  });

  it("keeps a fragment as it is", () => {
    expect(withVerifyFull(`${NEON}?sslmode=require#sslmode=require`)).toBe(
      `${NEON}?sslmode=verify-full#sslmode=require`,
    );
  });

  it("follows the last uselibpqcompat, as pg does", () => {
    expect(
      withVerifyFull(
        `${NEON}?uselibpqcompat=true&uselibpqcompat=false&sslmode=require`,
      ),
    ).toBe(
      `${NEON}?uselibpqcompat=true&uselibpqcompat=false&sslmode=verify-full`,
    );
  });

  it.each([
    [
      "no options, like the local database",
      "postgresql://postgres:postgres@localhost:5432/prompt_library",
    ],
    ["verify-full already", `${NEON}?sslmode=verify-full`],
    ["sslmode=disable", `${NEON}?sslmode=disable`],
    ["sslmode=no-verify", `${NEON}?sslmode=no-verify`],
    ["a mode pg doesn't know", `${NEON}?sslmode=Require`],
    ["libpq's meanings", `${NEON}?sslmode=require&uselibpqcompat=true`],
    [
      "libpq's meanings, named first",
      `${NEON}?uselibpqcompat=true&sslmode=require`,
    ],
    [
      "libpq's meanings, with a pasted newline",
      `${NEON}?sslmode=require&uselibpqcompat=true\n`,
    ],
    [
      "an option that only looks like sslmode",
      `${NEON}?xsslmode=require&sslmode_x=require`,
    ],
    ["an option pg names ?sslmode", `${NEON}??sslmode=require`],
    ["another option pg names ?sslmode", `${NEON}?x=1&?sslmode=require`],
    [
      "an encoded name pg doesn't decode, after encoding the address",
      "postgresql://u:100%@db.example.com/app?ssl%6Dode=require",
    ],
    [
      "a password that looks like an option, with no options",
      "postgresql://u:x&sslmode=require&y@db.example.com/app?channel_binding=require",
    ],
    ["a ? in the fragment", `${NEON}#x?sslmode=require`],
    ["a socket path", "/var/run/postgresql app?sslmode=require"],
    // Rewriting would remove the space, so pg would stop encoding the address
    // and read the database name as "dmb" instead of "d%6Db".
    [
      "an address pg would read differently once rewritten",
      "postgresql://u:p@db.example.com/d%6Db?sslmode=prefer &sslmode=require",
    ],
  ])("leaves %s alone", (_, connectionString) => {
    expect(withVerifyFull(connectionString)).toBe(connectionString);
  });

  it("gives pg the same settings as before, without its warning", () => {
    const warn = vi.spyOn(process, "emitWarning").mockImplementation(() => {});
    const addresses = [
      `${NEON}?sslmode=require&channel_binding=require`,
      `${NEON}?sslmode=require&channel_binding=require\n`,
      `${NEON}?sslmode=require\n`,
      `${NEON}?sslmode=prefer`,
      `${NEON}?sslmode=verify-ca`,
      `${NEON}?ssl%6Dode=require`,
      `${NEON}?ssl\tmode=require`,
      "postgresql://u:p w@db.example.com/app?sslmode=require",
      "postgresql://u:p w@db.example.com/app?ssl\tmode=disable&sslmode=require",
      "postgresql://u:x&sslmode=require&y@db.example.com/app?sslmode=require",
      `${NEON}?uselibpqcompat=true&uselibpqcompat=false&sslmode=require`,
    ];
    const rewritten = addresses.map(withVerifyFull);
    rewritten.forEach((address, i) => expect(address).not.toBe(addresses[i]));

    // pg warns only once per process, so read the new addresses first.
    const after = rewritten.map(connectionSettings);
    expect(warn).not.toHaveBeenCalled();

    const before = addresses.map(connectionSettings);
    expect(after).toEqual(before);
    // The old addresses do warn, so the check above can see a warning.
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("treated as aliases for 'verify-full'"),
    );
    // The strict check is what pg uses: certificates are verified.
    expect(after[0]).toHaveProperty("ssl", {});
  });
});
