import axe from "axe-core";

// axe in unit tests, for components the end-to-end tests can't reach yet
// because they need a signed-in user. Same WCAG 2.2 A and AA rules as
// e2e/accessibility.spec.ts, less the ones that need a real page.

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/**
 * What axe finds in `container`, one line per problem, so a failing test
 * reads `expect(await axeViolations(container)).toEqual([])`.
 */
export async function axeViolations(container: Element): Promise<string[]> {
  const { violations } = await axe.run(container, {
    runOnly: { type: "tag", values: WCAG },
    rules: {
      // jsdom has no layout or computed colors; the e2e tests check these.
      "color-contrast": { enabled: false },
      "target-size": { enabled: false },
    },
  });
  return violations.map(
    (violation) =>
      `${violation.id} (${violation.impact}): ${violation.nodes
        .map((node) => node.target.join(" "))
        .join(", ")}`,
  );
}
