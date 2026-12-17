import { describe, expect, it } from "vitest";

describe("test setup", () => {
  it("registers the jest-dom matchers on the global expect", () => {
    const paragraph = document.createElement("p");
    document.body.append(paragraph);
    expect(paragraph).toBeInTheDocument();
  });
});
