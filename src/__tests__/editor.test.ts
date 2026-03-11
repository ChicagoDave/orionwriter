import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { OrionWriter } from "../editor.js";

describe("OrionWriter", () => {
  let root: HTMLDivElement;

  beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
  });

  afterEach(() => {
    root.remove();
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

  it("renders table with contenteditable cells", () => {
    new OrionWriter(root, {
      content: '<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>',
    });

    const ths = root.querySelectorAll("th[contenteditable='true']");
    const tds = root.querySelectorAll("td[contenteditable='true']");
    expect(ths.length).toBe(2);
    expect(tds.length).toBe(2);
    expect((ths[0] as HTMLElement).innerHTML).toBe("A");
    expect((tds[0] as HTMLElement).innerHTML).toBe("1");
  });

  it("renders image block with alignment controls", () => {
    new OrionWriter(root, {
      content: '<figure class="img-left"><img src="test.jpg" alt="Test"></figure>',
    });

    expect(root.querySelector(".ow-block-image")).toBeTruthy();
    expect(root.querySelector(".ow-image-wrap.ow-img-left")).toBeTruthy();
    expect(root.querySelector(".ow-image-preview")).toBeTruthy();
    const alignBtns = root.querySelectorAll(".ow-align-btn");
    expect(alignBtns.length).toBe(3);
  });

  it("getHTML round-trips table content", () => {
    const writer = new OrionWriter(root, {
      content: '<table><thead><tr><th>Name</th><th>Age</th></tr></thead><tbody><tr><td>Alice</td><td>30</td></tr></tbody></table>',
    });

    const html = writer.getHTML();
    expect(html).toContain("<th>Name</th>");
    expect(html).toContain("<td>Alice</td>");
    expect(html).toContain("<td>30</td>");
  });

  it("getHTML round-trips image with alignment", () => {
    const writer = new OrionWriter(root, {
      content: '<figure class="img-right"><img src="pic.jpg" alt="Picture"></figure>',
    });

    const html = writer.getHTML();
    expect(html).toContain('class="img-right"');
    expect(html).toContain('src="pic.jpg"');
    expect(html).toContain('alt="Picture"');
  });

  it("renders list items with correct block types", () => {
    new OrionWriter(root, {
      content: "<ol><li>First</li><li>Second</li></ol><ul><li>A</li></ul>",
    });

    const olItems = root.querySelectorAll(".ow-block-ol-item");
    const ulItems = root.querySelectorAll(".ow-block-ul-item");
    expect(olItems.length).toBe(2);
    expect(ulItems.length).toBe(1);
  });

  it("getHTML groups list items correctly", () => {
    const writer = new OrionWriter(root, {
      content: "<ol><li>First</li><li>Second</li></ol>",
    });

    const html = writer.getHTML();
    expect(html).toBe("<ol><li>First</li><li>Second</li></ol>");
  });
});
