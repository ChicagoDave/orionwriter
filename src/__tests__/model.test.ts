import { describe, it, expect } from "vitest";
import { parseHTML, renderHTML, type Document } from "../model.js";

describe("parseHTML", () => {
  it("returns a single empty paragraph for empty input", () => {
    const doc = parseHTML("");
    expect(doc.blocks).toHaveLength(1);
    expect(doc.blocks[0].type).toBe("paragraph");
    expect(doc.blocks[0].content).toBe("");
  });

  it("parses a paragraph", () => {
    const doc = parseHTML("<p>Hello world</p>");
    expect(doc.blocks).toHaveLength(1);
    expect(doc.blocks[0].type).toBe("paragraph");
    expect(doc.blocks[0].content).toBe("Hello world");
  });

  it("parses multiple paragraphs", () => {
    const doc = parseHTML("<p>First</p><p>Second</p>");
    expect(doc.blocks).toHaveLength(2);
    expect(doc.blocks[0].content).toBe("First");
    expect(doc.blocks[1].content).toBe("Second");
  });

  it("parses headings h1-h4", () => {
    const doc = parseHTML("<h1>Title</h1><h2>Subtitle</h2><h3>Section</h3><h4>Sub-section</h4>");
    expect(doc.blocks).toHaveLength(4);
    expect(doc.blocks[0].type).toBe("h1");
    expect(doc.blocks[1].type).toBe("h2");
    expect(doc.blocks[2].type).toBe("h3");
    expect(doc.blocks[3].type).toBe("h4");
  });

  it("parses inline formatting within paragraphs", () => {
    const doc = parseHTML("<p>This is <strong>bold</strong> and <em>italic</em> and <s>struck</s></p>");
    expect(doc.blocks[0].content).toBe("This is <strong>bold</strong> and <em>italic</em> and <s>struck</s>");
  });

  it("parses an ordered list", () => {
    const doc = parseHTML("<ol><li>First</li><li>Second</li></ol>");
    expect(doc.blocks).toHaveLength(2);
    expect(doc.blocks[0].type).toBe("ol-item");
    expect(doc.blocks[0].content).toBe("First");
    expect(doc.blocks[1].type).toBe("ol-item");
    expect(doc.blocks[1].content).toBe("Second");
  });

  it("parses an unordered list", () => {
    const doc = parseHTML("<ul><li>Alpha</li><li>Beta</li></ul>");
    expect(doc.blocks).toHaveLength(2);
    expect(doc.blocks[0].type).toBe("ul-item");
    expect(doc.blocks[1].type).toBe("ul-item");
  });

  it("parses a table with thead and tbody", () => {
    const html = `<table>
      <caption>Sales</caption>
      <thead><tr><th>Name</th><th>Amount</th></tr></thead>
      <tbody><tr><td>Alice</td><td>100</td></tr><tr><td>Bob</td><td>200</td></tr></tbody>
    </table>`;
    const doc = parseHTML(html);
    expect(doc.blocks).toHaveLength(1);
    const block = doc.blocks[0];
    expect(block.type).toBe("table");
    expect(block.data).toBeDefined();
    const data = block.data as any;
    expect(data.title).toBe("Sales");
    expect(data.headers).toEqual(["Name", "Amount"]);
    expect(data.rows).toHaveLength(2);
    expect(data.rows[0]).toEqual(["Alice", "100"]);
  });

  it("parses an image with alignment class", () => {
    const doc = parseHTML('<figure class="img-left"><img src="test.jpg" alt="Test"></figure>');
    expect(doc.blocks).toHaveLength(1);
    const block = doc.blocks[0];
    expect(block.type).toBe("image");
    const data = block.data as any;
    expect(data.src).toBe("test.jpg");
    expect(data.alt).toBe("Test");
    expect(data.align).toBe("left");
  });

  it("parses a standalone img element", () => {
    const doc = parseHTML('<img src="photo.png" alt="Photo">');
    expect(doc.blocks).toHaveLength(1);
    expect(doc.blocks[0].type).toBe("image");
    const data = doc.blocks[0].data as any;
    expect(data.src).toBe("photo.png");
    expect(data.align).toBe("center");
  });

  it("parses mixed content", () => {
    const html = "<h1>Title</h1><p>Intro</p><ul><li>A</li><li>B</li></ul><p>End</p>";
    const doc = parseHTML(html);
    expect(doc.blocks).toHaveLength(5);
    expect(doc.blocks.map((b) => b.type)).toEqual(["h1", "paragraph", "ul-item", "ul-item", "paragraph"]);
  });
});

describe("renderHTML", () => {
  it("renders empty string for document with empty paragraph", () => {
    const doc: Document = { blocks: [{ id: "1", type: "paragraph", content: "" }] };
    expect(renderHTML(doc)).toBe("<p></p>");
  });

  it("renders paragraphs", () => {
    const doc: Document = {
      blocks: [
        { id: "1", type: "paragraph", content: "Hello" },
        { id: "2", type: "paragraph", content: "World" },
      ],
    };
    expect(renderHTML(doc)).toBe("<p>Hello</p>\n<p>World</p>");
  });

  it("renders headings", () => {
    const doc: Document = {
      blocks: [{ id: "1", type: "h2", content: "Title" }],
    };
    expect(renderHTML(doc)).toBe("<h2>Title</h2>");
  });

  it("groups consecutive ol-items into a single <ol>", () => {
    const doc: Document = {
      blocks: [
        { id: "1", type: "ol-item", content: "First" },
        { id: "2", type: "ol-item", content: "Second" },
      ],
    };
    expect(renderHTML(doc)).toBe("<ol><li>First</li><li>Second</li></ol>");
  });

  it("groups consecutive ul-items into a single <ul>", () => {
    const doc: Document = {
      blocks: [
        { id: "1", type: "ul-item", content: "A" },
        { id: "2", type: "ul-item", content: "B" },
      ],
    };
    expect(renderHTML(doc)).toBe("<ul><li>A</li><li>B</li></ul>");
  });

  it("renders a table with caption, thead, and tbody", () => {
    const doc: Document = {
      blocks: [
        {
          id: "1",
          type: "table",
          content: "",
          data: {
            title: "Sales",
            headers: ["Name", "Amount"],
            rows: [["Alice", "100"]],
          },
        },
      ],
    };
    const html = renderHTML(doc);
    expect(html).toContain("<caption>Sales</caption>");
    expect(html).toContain("<thead><tr><th>Name</th><th>Amount</th></tr></thead>");
    expect(html).toContain("<td>Alice</td><td>100</td>");
  });

  it("renders an image with alignment class", () => {
    const doc: Document = {
      blocks: [
        {
          id: "1",
          type: "image",
          content: "",
          data: { src: "test.jpg", alt: "Test image", align: "right" },
        },
      ],
    };
    const html = renderHTML(doc);
    expect(html).toContain('class="img-right"');
    expect(html).toContain('src="test.jpg"');
    expect(html).toContain('alt="Test image"');
  });
});

describe("parseHTML → renderHTML round-trip", () => {
  it("round-trips a paragraph", () => {
    const original = "<p>Hello <strong>world</strong></p>";
    const result = renderHTML(parseHTML(original));
    expect(result).toBe(original);
  });

  it("round-trips headings", () => {
    const original = "<h2>My Title</h2>";
    const result = renderHTML(parseHTML(original));
    expect(result).toBe(original);
  });

  it("round-trips an ordered list", () => {
    const original = "<ol><li>First</li><li>Second</li></ol>";
    const result = renderHTML(parseHTML(original));
    expect(result).toBe(original);
  });

  it("round-trips a table", () => {
    const html = "<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>";
    const doc = parseHTML(html);
    const result = renderHTML(doc);
    expect(result).toContain("<th>A</th><th>B</th>");
    expect(result).toContain("<td>1</td><td>2</td>");
  });

  it("round-trips an image", () => {
    const html = '<figure class="img-center"><img src="pic.jpg" alt="Pic"></figure>';
    const doc = parseHTML(html);
    const result = renderHTML(doc);
    expect(result).toContain('class="img-center"');
    expect(result).toContain('src="pic.jpg"');
    expect(result).toContain('alt="Pic"');
  });
});
