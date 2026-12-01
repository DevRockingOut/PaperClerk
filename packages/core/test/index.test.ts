import { describe, expect, it } from "vitest";
import { PACKAGE_NAME } from "../src/index";

describe("@paperclerk/core", () => {
  it("loads", () => {
    expect(PACKAGE_NAME).toBe("@paperclerk/core");
  });
});
