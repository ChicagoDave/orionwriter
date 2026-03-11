import { describe, it, expect, beforeEach } from "vitest";
import { OrionWriter } from "../editor.js";

describe("OrionWriter", () => {
  let root: HTMLDivElement;

  beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
  });

  it("renders contenteditable blocks from HTML", () => {
    const writer = new OrionWriter(root, {
      content: "<p>Hello</p><p>World</p>",
    });

    const editables = root.querySelectorAll("[contenteditable='true']");
    expect(editables.length).toBeGreaterThanOrEqual(2);
    expect((editables[0] as HTMLElement).innerHTML).toBe("Hello");
    expect((editables[1] as HTMLElement).innerHTML).toBe("World");
  });

  it("creates root and editor structure", () => {
    new OrionWriter(root, { content: "<p>Test</p>" });

    expect(root.classList.contains("ow-root")).toBe(true);
    expect(root.querySelector(".ow-toolbar")).toBeTruthy();
    expect(root.querySelector(".ow-editor")).toBeTruthy();
  });

  it("getHTML returns serialized content", () => {
    const writer = new OrionWriter(root, {
      content: "<h2>Title</h2><p>Body</p>",
    });

    const html = writer.getHTML();
    expect(html).toContain("<h2>Title</h2>");
    expect(html).toContain("<p>Body</p>");
  });

  it("setHTML replaces content", () => {
    const writer = new OrionWriter(root, { content: "<p>Old</p>" });
    writer.setHTML("<p>New</p>");

    const html = writer.getHTML();
    expect(html).toBe("<p>New</p>");
  });

  it("empty setHTML bootstraps a paragraph", () => {
    const writer = new OrionWriter(root, { content: "<p>Stuff</p>" });
    writer.setHTML("");

    const editables = root.querySelectorAll("[contenteditable='true']");
    expect(editables.length).toBe(1);
  });

  it("blocks have correct block types as CSS classes", () => {
    new OrionWriter(root, {
      content: "<h1>H</h1><p>P</p>",
    });

    expect(root.querySelector(".ow-block-h1")).toBeTruthy();
    expect(root.querySelector(".ow-block-paragraph")).toBeTruthy();
  });
});
