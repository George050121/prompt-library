import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TemplateText } from "./template-text";

describe("TemplateText", () => {
  it("highlights each variable and keeps the text around it", () => {
    const text = "Dear {{name}},\n{{user.name}} {{tone:warm}}";
    const { container } = render(
      <pre>
        <TemplateText text={text} />
      </pre>,
    );

    expect(container.textContent).toBe(text);
    expect(
      [...container.querySelectorAll("mark")].map((mark) => [
        mark.textContent,
        mark.title,
      ]),
    ).toEqual([
      ["{{name}}", "Filled in when you copy"],
      ["{{tone:warm}}", "Filled in when you copy. Default: warm"],
    ]);
  });
});
