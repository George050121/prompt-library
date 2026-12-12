// Which licenses let Discover copy a skill's text (PRO-57), and which files
// may hold terms. Pure functions, so they can be tested.
//
// Discover copies a skill's whole SKILL.md only when its license lets anyone
// copy and share it, as long as the author and license are credited, which
// Discover always does. Otherwise it keeps the name, a short description and
// a link. When in doubt, it doesn't copy: every check here fails closed.
//
// Which license a file holds is decided by a person, once for each version of
// the file (see `licenses` in ./sources.ts), not worked out from its text.

/**
 * Licenses that allow copying and sharing with credit. Licenses that forbid
 * commercial use or changes (CC-BY-NC, CC-BY-ND), require sharing alike
 * (GPL, CC-BY-SA) or are unknown are left out, so those skills are linked to.
 */
export const COPYABLE_LICENSES: ReadonlySet<string> = new Set([
  "MIT",
  "MIT-0",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "ISC",
  "0BSD",
  "Unlicense",
  "CC0-1.0",
  "CC-BY-4.0",
]);

/** Whether a skill under this license (an SPDX id) may be copied. */
export function isCopyable(license: string | null): boolean {
  return license !== null && COPYABLE_LICENSES.has(license);
}

// Other ways people write a license's name, by SPDX id. Compared in
// lowercase with spaces collapsed, so "Apache 1.0" never passes for 2.0.
const LICENSE_NAMES: Record<string, string[]> = {
  MIT: ["mit license", "the mit license", "mit licence"],
  "MIT-0": ["mit no attribution"],
  "Apache-2.0": [
    "apache 2.0",
    "apache license 2.0",
    "apache license, version 2.0",
    "apache license version 2.0",
  ],
  "BSD-2-Clause": ["bsd 2-clause", "bsd-2", "simplified bsd license"],
  "BSD-3-Clause": ["bsd 3-clause", "bsd-3", "new bsd license"],
  ISC: ["isc license"],
  "0BSD": ["bsd zero clause license"],
  Unlicense: ["the unlicense"],
  "CC0-1.0": ["cc0", "cc0 1.0"],
  "CC-BY-4.0": ["cc by 4.0", "cc-by 4.0"],
};

/**
 * Whether a skill's own `license` front matter lets Discover go by the
 * license that covers it (`license`, an SPDX id, in the file at
 * `licensePath`). The front matter may name that same license, or point to
 * that same file by its name, as anthropics/skills does with "Complete terms
 * in LICENSE.txt". Anything else means the skill has terms of its own.
 */
export function frontMatterAllows(
  value: string,
  license: string | null,
  licensePath: string | null,
): boolean {
  if (license === null) return false;
  const said = value.trim().toLowerCase().replace(/\s+/g, " ");
  if (said === license.toLowerCase()) return true;
  if (LICENSE_NAMES[license]?.includes(said)) return true;
  // "Apache-2.0 license", "the BSD-3-Clause License".
  if (/^(?:the )?(.+?) licen[cs]e$/.exec(said)?.[1] === license.toLowerCase()) {
    return true;
  }
  // A bare file name: no folders and no web address.
  const pointer =
    /^(?:(?:see|(?:complete |full )?terms in) )?(?:\.\/)?([^\s/\\]+?)\.?$/.exec(
      said,
    );
  return (
    pointer !== null &&
    licensePath !== null &&
    pointer[1] ===
      licensePath.slice(licensePath.lastIndexOf("/") + 1).toLowerCase()
  );
}

// The words of a file name that say it may hold terms, such as "LICENSE",
// "COPYING", "NOTICE", "TERMS", "EULA" or "CREDITS", or name a license, such
// as "GPL" or "GPLv3".
const TERMS_WORDS =
  /^(?:licen[cs](?:e|es|ing)\d*|unlicense|copying|copyrights?|notices?|eula|terms|tos|patents?|legal|agreements?|polic(?:y|ies)|clauses?|commons|noncommercial|proprietary|nc|nd|reuse|credits?|attributions?|acknowledg(?:e)?ments?|lizenz|licencia|licen[cç]a|licenza|cc0?|(?:gpl|agpl|lgpl|mpl|epl|eupl|apache|bsd|mit)(?:v?\d+(?:\.\d+)*)?|busl|sspl|elastic|polyform|isc|spdx)$/i;
// The same, where they aren't separate words.
const TERMS_ANYWHERE =
  /non[\s._-]?commercial|许可|授权|授權|版权|版權|ライセンス|著作権|著作權|라이선스|라이센스|저작권|лиценз/i;

/**
 * Whether this file name may hold a license or terms, such as "LICENSE",
 * "LICENSE-MIT", "COPYING.LESSER", "NOTICE", "TermsOfUse.md", "LICENSES.md"
 * or "CC-BY-NC-4.0.txt". Every such file near a skill has to be reviewed
 * before its text is copied, so this errs on the side of matching.
 */
export function isLicenseLikeFileName(name: string): boolean {
  return (
    TERMS_ANYWHERE.test(name) ||
    name
      // "TermsOfUse", "MITLicense".
      .replace(/([A-Z])(Licen[cs]e)/g, "$1 $2")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .split(/[\s._-]+/)
      .some((word) => TERMS_WORDS.test(word))
  );
}

/**
 * Whether this folder holds license files for the folder it's in, as REUSE's
 * "LICENSES" folder does. Every file in it counts as one, unless the folder
 * holds a skill (a skill may be called "legal").
 */
export function isLicenseFolderName(name: string): boolean {
  return /^(?:licen[cs](?:e|es|ing)|legal|copying)$/i.test(name);
}

/** Whether this file name is a license file proper, to link to first. */
export function isLicenseFileName(name: string): boolean {
  return /^(?:LICEN[CS]E|COPYING)(?:\.(?:md|txt))?$/i.test(name);
}
