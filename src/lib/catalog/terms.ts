// Whether a skill's own SKILL.md says anything about its terms (PRO-57).
//
// The license files that cover a skill are reviewed by hand (./sources.ts),
// but its SKILL.md changes every day without review. Its text is copied only
// when it says nothing about terms at all, in its front matter, its body, a
// comment or a heading, save for one plain `license:` line that points to
// the license file or names the same license. Anything else, such as "All
// rights reserved", "## License" or "not for commercial use", means Discover
// keeps only a link.
//
// The check reads the whole file as text, not as YAML or Markdown, so no
// structure (a nested key, a flow map, a fence it doesn't recognize) can hide
// a statement from it. It undoes the encodings that would still show the
// words to a reader: YAML and HTML escapes, markup, compatibility and
// accented forms, look-alike letters, invisible characters and line
// wrapping. It errs on the side of refusing: a skill that only talks about
// licenses in passing is kept as a link too.
//
// It catches terms stated in the common ways, in English and the languages
// below, not every way they could be put. That's why sources are picked by
// hand, and their skills read before they're added (./sources.ts).

import { parseSkillFile } from "./skill-file";

/**
 * What the SKILL.md says about its terms, such as "all rights reserved", or
 * null if it says nothing. `allows` decides whether its front matter's
 * `license` value is one Discover may copy under; that one line is the only
 * statement allowed.
 */
export function termsStatement(
  skillFile: string,
  allows: (value: string) => boolean,
): string | null {
  // Text that reads differently from how it's stored can't be checked.
  if (BIDI_CONTROLS.test(skillFile)) return "text that reads right to left";
  if (LOOKALIKES.test(skillFile)) return "look-alike letters";
  const key = termsKey(skillFile);
  if (key) return key;

  const text = latinSkeleton(
    withoutAllowedLicense(skillFile, allows)
      // A circled C, which NFKC would make a plain one.
      .replace(/[\u24B8\u24D2]/g, "©")
      .normalize("NFKC"),
  );
  for (const line of text.split(/\r\n|[\r\n\v\f\x85\u2028\u2029]/)) {
    // A line that starts with "Copyright", even with no year or symbol.
    // Underscores join the words of keys, such as copyright_year.
    const start = COPYRIGHT_LINE.exec(flatten(line.replace(/_/g, " ")));
    if (start) return start[1]!;
    // "(c) Acme Corp", "This skill is copyright Jane Doe": read in the
    // line's own case, so "avoid copyright violations" isn't one.
    const named =
      NAMED_COPYRIGHT.exec(line) ??
      IS_COPYRIGHT.exec(line) ??
      COPYRIGHT_NAME.exec(line);
    if (named && !/\([bB]\)/.test(line)) return named[0].trim();
  }
  // Once with underscores dropped, as in Markdown's _emphasis_, and once
  // with them as spaces, as in keys such as commercial_use.
  const flat = flatten(text);
  const spaced = flatten(text.replace(/_/g, " "));
  for (const pattern of TERMS) {
    const match = pattern.exec(flat) ?? pattern.exec(spaced);
    if (match) return match[0].trim();
  }
  return null;
}

// Characters that reorder text on screen, so it reads unlike what's stored.
const BIDI_CONTROLS = /[\u202A-\u202E\u2066-\u2069]/;
// Small capitals and other look-alike Latin letters, which NFKC keeps.
// (Superscript and subscript letters, as in "xᵢ", become plain ones.)
const LOOKALIKES =
  /[\u0250-\u02AF\u1D00-\u1D2B\u1D6B-\u1D9A\uA720-\uA7FF\uA4D0-\uA4FF]/u;

const COPYRIGHT_LINE =
  /^(?:[\s#>|+-]|\[|\d+[.)]|<!--)*(?:\w+ ?:)?\s*(copyright)\b/;
const NAMED_COPYRIGHT =
  /\([cC]\) (?:[A-Z][a-z]+ )*[A-Z][a-zA-Z]+(?: (?:Inc|Corp|LLC|Ltd|GmbH)\.?)?\s*(?:\d{4})?\.?\s*$/;
const IS_COPYRIGHT = /\b(?:is|are) copyright\b/i;
// "Copyright Jane Doe" in a sentence: a name, capitalized, after it.
const COPYRIGHT_NAME = /\b[Cc]opyright (?:[A-Z][a-z]+ ){0,3}[A-Z][a-z]+\b/;

/** A front matter key about terms, such as `terms_of_use:` or `legal:`. */
function termsKey(skillFile: string): string | null {
  for (const line of parseSkillFile(skillFile).rawFrontMatter.split("\n")) {
    const match =
      /(?:^\s*(?:- )?|[{,]\s*)["']?((?:terms|tos|legal|restrictions?|rights|commercial|distribution|sharing|copyright)(?:[_-][\w-]*)?)["']?\s*:/i.exec(
        line,
      );
    if (match) return match[1]!.toLowerCase();
  }
  return null;
}

// Letters of scripts with look-alikes of Latin ones, such as Cyrillic "е".
const LATIN = /\p{Script=Latin}/u;
const LATIN_LOOKALIKES =
  /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Cherokee}]/u;
// Cyrillic and Greek letters that look like Latin ones, as the Latin letter.
const SKELETON: Record<string, string> = {
  // Cyrillic
  "\u0430": "a",
  "\u0432": "b",
  "\u0435": "e",
  "\u0451": "e",
  "\u043A": "k",
  "\u043C": "m",
  "\u043D": "h",
  "\u043E": "o",
  "\u0440": "p",
  "\u0441": "c",
  "\u0442": "t",
  "\u0443": "y",
  "\u0445": "x",
  "\u0456": "i",
  "\u0457": "i",
  "\u0458": "j",
  "\u0455": "s",
  "\u0501": "d",
  "\u04BB": "h",
  "\u04CF": "l",
  "\u051B": "q",
  "\u051D": "w",
  "\u04AF": "y",
  "\u0410": "a",
  "\u0412": "b",
  "\u0415": "e",
  "\u041A": "k",
  "\u041C": "m",
  "\u041D": "h",
  "\u041E": "o",
  "\u0420": "p",
  "\u0421": "c",
  "\u0422": "t",
  "\u0425": "x",
  "\u0406": "i",
  "\u0408": "j",
  "\u0405": "s",
  "\u04AE": "y",
  // Greek
  "\u03B1": "a",
  "\u03B2": "b",
  "\u03B3": "y",
  "\u03B5": "e",
  "\u03B9": "i",
  "\u03BA": "k",
  "\u03BD": "v",
  "\u03BF": "o",
  "\u03C1": "p",
  "\u03C4": "t",
  "\u03C5": "u",
  "\u03C7": "x",
  "\u03C9": "w",
  "\u0391": "a",
  "\u0392": "b",
  "\u0395": "e",
  "\u0396": "z",
  "\u0397": "h",
  "\u0399": "i",
  "\u039A": "k",
  "\u039C": "m",
  "\u039D": "n",
  "\u039F": "o",
  "\u03A1": "p",
  "\u03A4": "t",
  "\u03A5": "y",
  "\u03A7": "x",
};

/**
 * The text with words that mix Latin letters with look-alikes, such as
 * "licеnse" with a Cyrillic "е", spelt in Latin. Words wholly in another
 * script, such as Greek in "ΔG" or "μL", stay as they are.
 */
function latinSkeleton(text: string): string {
  // Word by word, so each letter is looked at once.
  return text.replace(/[\p{L}\p{M}]+/gu, (word) =>
    LATIN.test(word) && LATIN_LOOKALIKES.test(word)
      ? Array.from(word, (letter) => SKELETON[letter] ?? letter).join("")
      : word,
  );
}

/** The file without its one allowed `license:` line, if it has one. */
function withoutAllowedLicense(
  skillFile: string,
  allows: (value: string) => boolean,
): string {
  const { frontMatter, rawFrontMatter } = parseSkillFile(skillFile);
  const value = frontMatter.license;
  if (value === undefined || !allows(value)) return skillFile;
  // Only a plain line, read as written: `license: value` or with the value
  // in quotes, with no comment and nothing going on below it.
  const lines = rawFrontMatter.split("\n");
  const index = lines.findIndex((line) => {
    if (!/^license:[ \t]/.test(line)) return false;
    const written = line.slice("license:".length).trim();
    if (written.includes("#")) return false;
    const unquoted =
      /^"([^"\\]*)"$/.exec(written)?.[1] ??
      /^'([^']*)'$/.exec(written)?.[1] ??
      (/^[^"'&!*|>[{%@`]/.test(written) ? written : undefined);
    return unquoted === value;
  });
  if (index === -1 || /^[ \t]+\S/.test(lines[index + 1] ?? "")) {
    return skillFile;
  }
  // The front matter starts on the file's second line.
  const fileLines = skillFile.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
  fileLines.splice(index + 1, 1);
  return fileLines.join("\n");
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  copy: "©",
  nbsp: " ",
  shy: "",
  zwj: "",
  zwnj: "",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

/**
 * The text as a reader sees it, in one line of lowercase words: escapes
 * decoded, markup, accents and invisible characters dropped, emphasis
 * markers gone and every run of spaces and line breaks made one space.
 */
function flatten(text: string): string {
  return (
    text
      // YAML's escapes, such as \x6c for "l".
      .replace(
        /\\(?:x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4})|U([0-9a-fA-F]{8}))/g,
        (_, a, b, c) => codePoint(parseInt(a ?? b ?? c, 16)),
      )
      // HTML's, such as &#108; or &copy;.
      .replace(/&#(?:x([0-9a-fA-F]{1,6})|(\d{1,7}));/g, (_, hex, dec) =>
        codePoint(hex ? parseInt(hex, 16) : Number(dec)),
      )
      .replace(
        /&([a-z]+);/gi,
        (entity, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? entity,
      )
      // Markup a reader doesn't see: HTML tags and Markdown's escapes.
      .replace(/<\/?[a-z][^<>]*>/gi, "")
      .replace(/\\([!-/:-@[-`{-~])/g, "$1")
      .normalize("NFKD")
      .replace(/[\u2010-\u2012\u2212]/g, "-")
      .replace(/[\p{M}\p{Cf}]/gu, "")
      // Puts back together what NFKD took apart but a reader sees as one,
      // such as Korean syllables.
      .normalize("NFC")
      .replace(/[*_~`]+/g, "")
      .replace(/\s+/g, " ")
      .toLowerCase()
  );
}

function codePoint(value: number): string {
  return value <= 0x10ffff ? String.fromCodePoint(value) : "";
}

// What a statement of terms says, in the forms people write it. Each is
// tested against the flattened text. Each word in another script is written
// as it reads after NFKD drops its marks: "禁す" for "禁ず".
const TERMS: RegExp[] = [
  // The words themselves, in English and the authors' other languages.
  /licen[cs]|\bli[sc]+[ce]n[sc]e/,
  /\b(?:lizenz|licenza|licencia|licenca|licentie|licencja)/,
  /лиценз|ライセンス|许可证|許可證|라이선스|라이센스|授权|授權/,
  /版权|版權|著作権|著作權|著作权|저작권|商用|商业|商業|営利|禁止|禁す|無断|无断|무단|转载|轉載|利用規約|使用条款|使用條款/,
  /\b(?:eula|spdx|copyleft)|\broyalt(?:y|ies)\b/,
  /\b[al]?gpl\b|\bgnu (?:general|lesser|affero|free)/,
  /creative ?commons|\bcc[- ]?(?:by|0|zero)\b/,
  // A license named by its id, without the word "license". (Not "MIT" or
  // "ISC" alone, which are ordinary words too.)
  /\b(?:apache[- ]?2(?:\.0)?|(?:mpl|epl|eupl|busl|sspl|osl|cddl)-?\d(?:\.\d)?|elastic-2\.0|elv2|polyform|wtfpl|bsd-[234]-clause|mit-0|0bsd)\b/,
  // A copyright notice: "©", "(c) 2026" (a bare "(c)" is a list marker),
  // "Copyright 2026", "copyright (c)" or "copyrighted". (Lines that start
  // with "Copyright", and "(c) Acme Corp", are checked above.)
  /©|\(c\) ?\d|\bcopyright(?:ed| ?(?:\d|:|\(c\)|by\b|holder|owner|notice|law|protect))/,
  /\ball rights? (?:are )?reserved|\brights reserved/,
  /droits reserves|derechos reservados|reservados todos los derechos|direitos reservados|diritti riservati|rechte vorbehalten|rechten voorbehouden|prawa zastrzezone|все права защищены|保留所有权利|모든 권리 보유/,
  /derechos de autor|droits? d['’]auteur|reproduction interdite|urheberrecht|direitos autorais|diritto d['’]autore|riproduzione riservata|auteursrecht|prawa autorskie|авторск(?:ое|ие) прав/,
  /\b(?:is|are) (?:the )?(?:sole |exclusive )?property of\b|(?:^|[.!] )property of\b/,
  /\bproprietary\b/,
  // Who may use it, and for what.
  /\bnon-? ?commercial|\bcommercial (?:use|purpose|usage|redistribution|resale|reuse|distribution|license|licen)/,
  /\b(?:personal|internal|educational|private|evaluation|academic|non-?profit) (?:use|purposes?) only\b/,
  /\bfor (?:personal|internal|educational|private|evaluation|academic|non-?profit|research|demonstration|learning|study)(?:(?:,| and| or) (?:personal|internal|educational|private|evaluation|academic|non-?profit|research|demonstration|learning|study))* (?:use|purposes?)\b/,
  /\bfor (?:research|evaluation|demonstration|learning|personal|internal) only\b/,
  /\b(?:internal|confidential) (?:use )?only(?= ?[.!:-]| ?$)/,
  /\b(?:for|restricted to|only for(?: use by)?) [\w&.-]+ (?:employees|staff|customers|members|clients) only\b|\brestricted to [\w&.-]+ (?:employees|staff|customers|members|clients)\b|\bonly for use by\b/,
  /\bnot (?:be )?for (?:re-?)?(?:distribution|sale|resale|commercial)|\bnot for (?:public|external) (?:use|distribution|release)/,
  /\b(?:do not|don['’]t) use (?:this |it )?(?:\w+ )?commercially\b/,
  // Bans on copying, sharing and selling: "may not be copied", "you shall
  // not resell", "do not distribute", "distribution is prohibited". Not
  // instructions such as "don't copy the example", which skills are full of.
  /\b(?:may|must|shall|can|should|is|are) ?(?:not|n['’]t|never) (?:to )?be (?:copied|redistributed|reproduced|republished|resold|sold|shared|distributed|reposted|relicensed|used)/,
  /\bnot to be (?:copied|shared|distributed|reproduced|sold|resold|republished)|\bnot to (?:sell|resell|redistribute)\b/,
  /\byou (?:may|shall) ?(?:not|n['’]t|never) (?:copy|redistribute|reproduce|republish|resell|sell|share|distribute|repost|relicense|use)\b/,
  /\byou (?:cannot|can['’]t|must ?not|mustn['’]t|are not (?:allowed|permitted) to) (?:copy|share|sell|resell|distribute|redistribute|republish|reproduce)\b(?:,? (?:or|and) \w+)* (?:this|these|it\b|the (?:skill|file|content))/,
  /\b(?:do|please) ?(?:not|n['’]t) (?:distribute|resell|republish|repost|redistribute)\b/,
  /\b(?:do|please) ?(?:not|n['’]t) (?:copy|share|reproduce|sell)\b(?:,? (?:or|and) \w+)* (?:this|these) (?:skill|file|document|content|material|prompt|guide)s?\b/,
  /\b(?:copying|distribution|reproduction|sharing|resale|reselling|selling|modification)\b.{0,60}?\b(?:prohibited|forbidden|not (?:allowed|permitted))/,
  /\bno (?:copying|redistribution|resale|reselling|commercial|reproduction|derivative)|\bno modifications? (?:allowed|permitted)|\bmodifications? (?:is|are) not (?:allowed|permitted)/,
  /\br[ei]distribu/,
  /\bunauthori[sz]ed (?:copying|copies|use|reproduction|distribution|duplication|sharing)/,
  /\b(?:reproduc|cop(?:y|ie|yi)|distribut|shar|reus|resell|republish)\w* without (?:the )?(?:prior )?(?:express )?(?:written )?(?:permission|consent)/,
  /\b(?:reuse|reusing|copying|redistribution|reproduction) (?:requires|needs) (?:prior |written )*permission/,
  /\bwithout (?:the )?(?:prior )?(?:express )?(?:written )?(?:permission|consent) (?:of|from)\b/,
  // Terms pages and agreements.
  /\bterms ?(?:&|and|of)[ -]?(?:conditions|use|usage|service)\b/,
  /\bt ?& ?cs?\b/,
  /\bconditions of use\b|\busage terms\b|\busage policy\b|\bacceptable use policy\b/,
  /\bsubject to (?:the|our|[\w.-]+['’]s) (?:[\w.-]+ )?(?:terms|agreement|policy|conditions)/,
  /\bby using this\b.{0,60}?\byou agree\b/,
  /\bgoverned by\b.{0,40}?\bagreement\b/,
  /\btos\b(?! ?-)(?<!how-?tos)/,
  /\bcommons clause\b/,
  /(?:^|\s)terms ?: ?(?:https?:|see\b)/,
  /\]\((?:[^)\s]{0,200}\/)?(?:terms|copying|eula|legal)(?:[-_. ][^)\s/]{0,50})?\)/,
];
