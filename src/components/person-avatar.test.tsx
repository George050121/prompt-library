import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { initials, PersonAvatar, personName } from "./person-avatar";

describe("personName", () => {
  it("is the name, or “Unnamed member” without one", () => {
    expect(personName("Grace Teammate")).toBe("Grace Teammate");
    expect(personName(null)).toBe("Unnamed member");
    expect(personName("  ")).toBe("Unnamed member");
  });
});

describe("initials", () => {
  it("takes the first letters of up to two words", () => {
    expect(initials("grace hopper")).toBe("GH");
    expect(initials("Ada Lovelace King")).toBe("AL");
    expect(initials("Ada")).toBe("A");
    expect(initials(null)).toBe("?");
    expect(initials(" ")).toBe("?");
  });
});

describe("PersonAvatar", () => {
  it("shows initials until a picture loads, hidden from screen readers", () => {
    const { container } = render(
      <p>
        <PersonAvatar person={{ name: "Grace Teammate", image: null }} />
        Grace Teammate
      </p>,
    );
    expect(screen.getByText("GT")).toBeInTheDocument();
    expect(container.querySelector("[data-slot=avatar]")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });
});
