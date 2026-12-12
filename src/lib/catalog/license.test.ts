import { describe, expect, it } from "vitest";

import {
  frontMatterAllows,
  isCopyable,
  isLicenseFileName,
  isLicenseFolderName,
  isLicenseLikeFileName,
} from "./license";

describe("isCopyable", () => {
  it("allows only the open licenses", () => {
    expect(isCopyable("MIT")).toBe(true);
    expect(isCopyable("Apache-2.0")).toBe(true);
    expect(isCopyable("CC0-1.0")).toBe(true);
    for (const license of [
      "GPL-3.0",
      "CC-BY-NC-4.0",
      "CC-BY-SA-4.0",
      "NOASSERTION",
      "notice",
      null,
    ]) {
      expect(isCopyable(license), String(license)).toBe(false);
    }
  });
});

describe("frontMatterAllows", () => {
  const path = "skills/docx/LICENSE.txt";

  it("allows a pointer to the license file, or the same license", () => {
    for (const value of [
      "Complete terms in LICENSE.txt",
      "See LICENSE.txt",
      "LICENSE.txt",
      "./LICENSE.txt",
      "MIT",
      "mit",
      "MIT License",
      "The MIT  License",
    ]) {
      expect(frontMatterAllows(value, "MIT", path), value).toBe(true);
    }
    for (const value of [
      "Apache 2.0",
      "Apache-2.0 license",
      "the Apache-2.0 License",
    ]) {
      expect(frontMatterAllows(value, "Apache-2.0", path), value).toBe(true);
    }
    expect(
      frontMatterAllows("BSD-3-Clause license", "BSD-3-Clause", path),
    ).toBe(true);
  });

  it("refuses anything else", () => {
    for (const value of [
      "Proprietary",
      "Proprietary. LICENSE.txt has terms",
      "All rights reserved",
      "CC-BY-NC-4.0",
      "UNLICENSED",
      "Apache-2.0",
      "Apache-2.0 license",
      "GPL-3.0 license",
      "Non-commercial use only",
      "",
      // Files other than the one that covers it.
      "See LICENSE",
      "LICENSE.md",
      "Complete terms in docs/LICENSE.txt",
      "./skills/docx/LICENSE.txt",
      "https://example.com/LICENSE.txt",
      "See LICENSE.txt.prompts",
    ]) {
      expect(frontMatterAllows(value, "MIT", path), value).toBe(false);
    }
    // "Apache 1.0" isn't another way to write 2.0.
    expect(frontMatterAllows("Apache 1.0", "Apache-2.0", path)).toBe(false);
    expect(frontMatterAllows("MIT", null, path)).toBe(false);
    expect(frontMatterAllows("See LICENSE.txt", "MIT", null)).toBe(false);
  });
});

describe("license file names", () => {
  it("finds license files proper, to link to", () => {
    for (const name of [
      "LICENSE",
      "LICENSE.txt",
      "license.md",
      "LICENCE",
      "COPYING",
    ]) {
      expect(isLicenseFileName(name), name).toBe(true);
    }
    for (const name of ["LICENSE-MIT", "README.md", "license.json"]) {
      expect(isLicenseFileName(name), name).toBe(false);
    }
  });

  it("finds anything that may hold terms", () => {
    for (const name of [
      "LICENSE",
      "LICENSE.rst",
      "LICENSE-MIT",
      "MIT-LICENSE",
      "LICENSE-CC-BY-NC.md",
      "LICENSES.md",
      "LICENSING.md",
      "COPYING.LESSER",
      "COPYRIGHT",
      "UNLICENSE",
      "NOTICE",
      "THIRD_PARTY_NOTICES.md",
      "TERMS.md",
      "TermsOfUse.md",
      "LicenseAgreement.md",
      "TOS.md",
      "USE_POLICY.md",
      "Commons-Clause.md",
      "EULA.md",
      "PATENTS",
      "CC-BY-NC-4.0.txt",
      "GPL-3.0.txt",
      "LIZENZ.md",
      "REUSE.toml",
      // With a version, or written as one word.
      "GPLv3.txt",
      "AGPLv3.md",
      "LGPLv2.1.txt",
      "MPL2.txt",
      "MITLicense.txt",
      "LICENSE2.txt",
      "NonCommercial.md",
      "NON-COMMERCIAL.md",
      "PROPRIETARY.md",
      "许可证.md",
      // Credits for text taken from elsewhere.
      "CREDITS.md",
      "ATTRIBUTION.md",
      "ACKNOWLEDGMENTS.md",
    ]) {
      expect(isLicenseLikeFileName(name), name).toBe(true);
    }
    for (const name of [
      "README.md",
      "SKILL.md",
      "licensed.md",
      "long-term.md",
      "examples.md",
      "html2pptx.md",
      "pdf2image.py",
      "commercialization.md",
      "Ccache.md",
    ]) {
      expect(isLicenseLikeFileName(name), name).toBe(false);
    }
  });

  it("finds folders of license files", () => {
    for (const name of ["LICENSES", "LICENSE", "licensing", "legal"]) {
      expect(isLicenseFolderName(name), name).toBe(true);
    }
    for (const name of ["skills", "LICENSE-MIT", "docs"]) {
      expect(isLicenseFolderName(name), name).toBe(false);
    }
  });
});
