import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import Button from "./Button";

describe("Button", () => {
  it("呼ぶ側の余白の指定が、大きさの既定の余白より優先される", () => {
    const { getByRole } = render(<Button className="w-14 px-0">x</Button>);
    const classes = getByRole("button").className.split(" ");
    expect(classes).toContain("px-0");
    expect(classes).not.toContain("px-6");
  });

  it("余白を指定しなければ大きさの既定の余白が付く", () => {
    const { getByRole } = render(<Button size="sm">x</Button>);
    expect(getByRole("button").className.split(" ")).toContain("px-4");
  });
});
