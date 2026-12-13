import { describe, expect, it } from "vitest";

import { frontMatterAllows } from "./license";
import { termsStatement } from "./terms";

// Under an MIT license file at the repo's root.
const allows = (value: string) => frontMatterAllows(value, "MIT", "LICENSE");
const says = (skillFile: string) => termsStatement(skillFile, allows);
const withFrontMatter = (...lines: string[]) =>
  `---\nname: tdd\ndescription: Test first.\n${lines.join("\n")}\n---\n\nWrite the test first.\n`;
const withBody = (body: string) => `---\nname: tdd\n---\n\n${body}\n`;

describe("termsStatement", () => {
  it("says nothing for a skill that says nothing about terms", () => {
    for (const text of [
      withFrontMatter(),
      withBody("# TDD\n\nWrite the test, then the code."),
      // Prose and instructions that only sound like terms.
      withFrontMatter(
        "summary: Make original work to avoid copyright violations.",
      ),
      withBody("Don't copy the flow field example; build your own."),
      withBody("Do not reproduce anyone's SSN in the report."),
      withBody("Check (a) the inputs, (b) the outputs and (c) the edges."),
      withBody("Keep the data confidential."),
      withBody("Read the how-tos first."),
      withBody("Set royaltyReceiver on the contract."),
      // Science and maths, in Greek letters or with a micro sign.
      withBody("Add 10 \u00B5L of buffer; \u0394G and TNF\u03B1 fall."),
      withBody("Sum x\u1D62 over i."),
      "# Just instructions",
    ]) {
      expect(says(text), text).toBeNull();
    }
  });

  it("allows one plain license line that agrees", () => {
    for (const line of [
      "license: MIT",
      'license: "MIT"',
      "license: 'MIT License'",
      "license: See LICENSE",
      "license: MIT license",
    ]) {
      expect(says(withFrontMatter(line)), line).toBeNull();
    }
  });

  it("finds a license line that doesn't agree, or isn't plain", () => {
    for (const lines of [
      ["license: Proprietary"],
      ["license: CC-BY-NC-4.0"],
      ["license: Apache-2.0"],
      ["license: Complete terms in LICENSE.txt"],
      ['license: "MIT" (scripts only; the prompts are CC-BY-NC-4.0)'],
      ["license: MIT  # the prompts: no commercial use"],
      ["license: MIT", "  for the scripts only"],
      ["license: MIT", "license: MIT"],
      ["license: MIT", "metadata:", "  license: CC-BY-NC-4.0"],
      ["License: MIT"],
      ['"license": MIT'],
      ["license : MIT"],
    ]) {
      expect(says(withFrontMatter(...lines)), lines.join(" / ")).not.toBeNull();
    }
  });

  it("finds terms however the front matter is written", () => {
    for (const lines of [
      ["metadata: { license: Proprietary }"],
      ["metadata: [license: GPL-3.0-only]"],
      ["? license", ": Proprietary"],
      ["!!str license: Proprietary"],
      ["&k license: Proprietary"],
      ["<<: {license: Proprietary}"],
      ['"\\x6cicense": GPL-3.0-only'],
      ['"\\u006cicense": GPL-3.0-only'],
      ["licence: CC-BY-NC-4.0"],
      ["Lizenz: GPL-3.0-only"],
      ["licenza: GPL-3.0-only"],
      ["licença: CC-BY-SA-4.0"],
      ["ライセンス: GPL-3.0-only"],
      ["许可证: GPL-3.0-only"],
      ["spdx: GPL-3.0-only"],
      ["copyright: All rights reserved"],
      ["usage: Personal and educational use only. No commercial use."],
      ["author: Jane Doe (CC BY-SA 4.0)"],
      ["notes: Free to read, not for commercial use."],
      ["# This skill is licensed under GPL-3.0, not the repo's MIT."],
      // Hidden from a plain search by invisible or look-alike characters.
      ["li\u00ADcense: GPL-3.0-only"],
      ["lic\u200Bense: GPL-3.0-only"],
      ["ｌｉｃｅｎｓｅ: GPL-3.0-only"],
      ["lic\u0435nse: GPL-3.0-only"],
      ["notice: Propri\u00ADetary, all rights re\u00ADserved"],
      ["owner: Acme \u202Eesu laicremmoc rof ton\u202C"],
      ["owner: Acme ɴᴏᴛ ꜰᴏʀ ᴄᴏᴍᴍᴇʀᴄɪᴀʟ ᴜꜱᴇ"],
      ["owner: Acme, nót fór cómmércial üsé"],
      // A line break that YAML 1.1 reads, and Markdown doesn't.
      ["name2: x\u0085license: GPL-3.0-only"],
    ]) {
      expect(says(withFrontMatter(...lines)), lines.join(" / ")).not.toBeNull();
    }
  });

  it("finds terms in front matter it can't read", () => {
    for (const text of [
      "\n---\nname: tdd\nlicense: GPL-3.0-only\n---\nBody",
      "%YAML 1.2\n---\nname: tdd\nlicense: GPL-3.0-only\n---\nBody",
      "----\nname: tdd\nlicense: GPL-3.0-only\n----\nBody",
      "\uFEFF\uFEFF---\nname: tdd\nlicense: GPL-3.0-only\n---\nBody",
      "---\nname: tdd\nlicense: Proprietary\n\n# TDD",
      "--- # license: Proprietary\nname: tdd\n---\nBody",
    ]) {
      expect(says(text), JSON.stringify(text)).not.toBeNull();
    }
  });

  it("finds terms in the body, however they're wrapped", () => {
    for (const body of [
      "## License\n\nThis skill is licensed under CC BY-NC-SA 4.0.",
      "Licensed under the GNU General Public License v3.0.",
      "Free for personal use. Commercial use is prohibited.",
      "Copyright 2026 Acme Corp. Do not copy or redistribute this file.",
      "© 2026 Acme.",
      "(c) 2026 Acme.",
      "Copyright Acme Corp.",
      "Copyright 2026 Acme. All rights\nreserved.",
      "All  rights reserved.",
      "All\u00A0rights reserved.",
      "All ri\u00ADghts reserved.",
      "All **rights** reserved.",
      "All rights reserved &#8212; &copy; Acme",
      "This file may not be\ncopied or redistributed.",
      "Not for\nredistribution.",
      "You may not resell this skill.",
      "Proprietary and confidential.",
      "Unauthorized copying of this file is prohibited.",
      "Use is subject to the Terms of Use.",
      "Not to be shared without the prior written permission of Acme.",
      "<!-- Copyright 2026 Acme. Internal use only. -->",
      "~~MIT~~ All rights reserved.",
      "商用禁止。",
      "版权所有。",
      "Alle Rechte vorbehalten.",
      // Bans on sharing and copying.
      "Confidential. Do not distribute.",
      "Distribution of this skill is strictly prohibited.",
      "Not to be reproduced without written permission.",
      "Please don't share this skill outside the team.",
      // Who may use it.
      "For research purposes only.",
      "Internal only.",
      "For Acme employees only.",
      // Ownership.
      "All Right Reserved.",
      "All rights are reserved by Acme.",
      "(C) Jane Doe",
      "This skill is copyright Jane Doe.",
      "Text Copyright Jane Doe, used with thanks.",
      "<sub>Copyright Acme Inc.</sub>",
      "1. Copyright Acme",
      // Terms pages and agreements.
      "By using this skill you agree to Acme's terms.",
      "Use is subject to the Terms & Conditions.",
      "See the [terms](https://acme.example/legal/terms).",
      "Acceptable Use Policy applies.",
      // Another license, by its id alone.
      "Released under BUSL-1.1.",
      "PolyForm Strict 1.0.0",
      "Adapted from vibeship (Apache 2.0).",
      // Markup and typography.
      "All <b>rights</b> reserved.",
      "\\(c\\) 2026 Acme",
      "\u24B8 2026 Acme",
      "Non\u2011commercial use only.",
      "Lisence: Acme only.",
      // Other languages.
      "Reservados todos los derechos.",
      "Tous droits r\u00E9serv\u00E9s.",
      "Direitos autorais de Acme.",
      "\u8457\u4F5C\u6743\uFF1AAcme \u516C\u53F8\u3002",
      "\u0412\u0441\u0435 \u043F\u0440\u0430\u0432\u0430 \u0437\u0430\u0449\u0438\u0449\u0435\u043D\u044B.",
    ]) {
      expect(says(withBody(body)), body).not.toBeNull();
    }
  });

  it("finds each word it lists in another script", () => {
    // Korean syllables and kana with marks come apart under NFKD.
    for (const word of [
      "\uB77C\uC774\uC120\uC2A4",
      "\uC800\uC791\uAD8C",
      "\uBB34\uB2E8 \uBCF5\uC81C",
      "\u8907\u88FD\u3092\u7981\u305A\u308B",
      "\u30E9\u30A4\u30BB\u30F3\u30B9",
      "\u043B\u0438\u0446\u0435\u043D\u0437\u0438\u044F",
    ]) {
      expect(says(withBody(word)), word).not.toBeNull();
    }
  });

  it("finds front matter keys about terms", () => {
    for (const lines of [
      ["commercial_use: false"],
      ["terms_of_use: internal"],
      ["copyright_year: 2026"],
      ["legal: ask first"],
      ["metadata:", "  rights: Acme Corp"],
      ["meta: {author: acme, distribution: internal}"],
    ]) {
      expect(says(withFrontMatter(...lines)), lines.join(" / ")).not.toBeNull();
    }
  });

  it("says what it found", () => {
    expect(says(withBody("Copyright 2026 Acme. All rights reserved."))).toBe(
      "copyright",
    );
    expect(says(withBody("Acme \u202Eetavirp\u202C"))).toBe(
      "text that reads right to left",
    );
  });

  it("stays quick on a large file", () => {
    const started = performance.now();
    says(withBody("word ".repeat(100_000)));
    says(`---\n${"a: b\n".repeat(50_000)}---\n`);
    says(withBody(`${"\\x41".repeat(50_000)}&#65;`.repeat(2)));
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
