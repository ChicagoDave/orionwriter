import { describe, it, expect } from "vitest";
import { parseHTML, renderHTML, parseMarkdown, renderMarkdown, type Document } from "../model.js";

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

  it("parses image with right alignment", () => {
    const doc = parseHTML('<figure class="img-right"><img src="r.jpg" alt="Right"></figure>');
    const data = doc.blocks[0].data as any;
    expect(data.align).toBe("right");
  });

  it("parses a table without thead (th elements in first row)", () => {
    const html = "<table><tr><th>X</th><th>Y</th></tr><tr><td>1</td><td>2</td></tr></table>";
    const doc = parseHTML(html);
    const data = doc.blocks[0].data as any;
    expect(data.headers).toEqual(["X", "Y"]);
    expect(data.rows).toHaveLength(1);
    expect(data.rows[0]).toEqual(["1", "2"]);
  });

  it("parses an empty table with headers only", () => {
    const html = "<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody></tbody></table>";
    const doc = parseHTML(html);
    const data = doc.blocks[0].data as any;
    expect(data.headers).toEqual(["A", "B"]);
    expect(data.rows).toHaveLength(0);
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

  it("round-trips an unordered list", () => {
    const original = "<ul><li>Alpha</li><li>Beta</li></ul>";
    const result = renderHTML(parseHTML(original));
    expect(result).toBe(original);
  });

  it("round-trips an image with left alignment", () => {
    const html = '<figure class="img-left"><img src="left.jpg" alt="Left"></figure>';
    const doc = parseHTML(html);
    const result = renderHTML(doc);
    expect(result).toContain('class="img-left"');
    expect(result).toContain('src="left.jpg"');
  });

  it("round-trips mixed content preserving order", () => {
    const html = "<h1>Title</h1>\n<p>Body</p>\n<ol><li>One</li><li>Two</li></ol>\n<p>End</p>";
    const result = renderHTML(parseHTML(html));
    expect(result).toBe(html);
  });
});

describe("renderMarkdown", () => {
  it("renders a paragraph", () => {
    const doc: Document = { blocks: [{ id: "1", type: "paragraph", content: "Hello world" }] };
    expect(renderMarkdown(doc)).toBe("Hello world");
  });

  it("renders headings with # prefix", () => {
    const doc: Document = {
      blocks: [
        { id: "1", type: "h1", content: "Title" },
        { id: "2", type: "h2", content: "Subtitle" },
        { id: "3", type: "h3", content: "Section" },
        { id: "4", type: "h4", content: "Sub" },
      ],
    };
    const md = renderMarkdown(doc);
    expect(md).toContain("# Title");
    expect(md).toContain("## Subtitle");
    expect(md).toContain("### Section");
    expect(md).toContain("#### Sub");
  });

  it("renders inline formatting as markdown", () => {
    const doc: Document = {
      blocks: [{ id: "1", type: "paragraph", content: "This is <strong>bold</strong> and <em>italic</em> and <s>struck</s>" }],
    };
    expect(renderMarkdown(doc)).toBe("This is **bold** and *italic* and ~~struck~~");
  });

  it("renders ordered list with numbers", () => {
    const doc: Document = {
      blocks: [
        { id: "1", type: "ol-item", content: "First" },
        { id: "2", type: "ol-item", content: "Second" },
      ],
    };
    const md = renderMarkdown(doc);
    expect(md).toContain("1. First");
    expect(md).toContain("2. Second");
  });

  it("renders unordered list with dashes", () => {
    const doc: Document = {
      blocks: [
        { id: "1", type: "ul-item", content: "Alpha" },
        { id: "2", type: "ul-item", content: "Beta" },
      ],
    };
    const md = renderMarkdown(doc);
    expect(md).toContain("- Alpha");
    expect(md).toContain("- Beta");
  });

  it("renders a table as GFM", () => {
    const doc: Document = {
      blocks: [{
        id: "1", type: "table", content: "",
        data: { title: "Sales", headers: ["Name", "Amount"], rows: [["Alice", "100"]] },
      }],
    };
    const md = renderMarkdown(doc);
    expect(md).toContain("**Sales**");
    expect(md).toContain("| Name | Amount |");
    expect(md).toContain("| --- | --- |");
    expect(md).toContain("| Alice | 100 |");
  });

  it("renders an image", () => {
    const doc: Document = {
      blocks: [{
        id: "1", type: "image", content: "",
        data: { src: "pic.jpg", alt: "A picture", align: "center" },
      }],
    };
    expect(renderMarkdown(doc)).toBe("![A picture](pic.jpg)");
  });

  it("strips font tags", () => {
    const doc: Document = {
      blocks: [{ id: "1", type: "paragraph", content: '<font face="serif">Hello</font>' }],
    };
    expect(renderMarkdown(doc)).toBe("Hello");
  });
});

describe("parseMarkdown", () => {
  it("returns empty paragraph for empty input", () => {
    const doc = parseMarkdown("");
    expect(doc.blocks).toHaveLength(1);
    expect(doc.blocks[0].type).toBe("paragraph");
  });

  it("parses headings", () => {
    const doc = parseMarkdown("# Title\n## Subtitle");
    expect(doc.blocks).toHaveLength(2);
    expect(doc.blocks[0].type).toBe("h1");
    expect(doc.blocks[0].content).toBe("Title");
    expect(doc.blocks[1].type).toBe("h2");
  });

  it("parses paragraphs", () => {
    const doc = parseMarkdown("Hello\n\nWorld");
    expect(doc.blocks).toHaveLength(2);
    expect(doc.blocks[0].type).toBe("paragraph");
    expect(doc.blocks[0].content).toBe("Hello");
    expect(doc.blocks[1].content).toBe("World");
  });

  it("parses inline formatting", () => {
    const doc = parseMarkdown("**bold** and *italic* and ~~struck~~");
    expect(doc.blocks[0].content).toBe("<strong>bold</strong> and <em>italic</em> and <s>struck</s>");
  });

  it("parses bold-italic", () => {
    const doc = parseMarkdown("***both***");
    expect(doc.blocks[0].content).toBe("<strong><em>both</em></strong>");
  });

  it("parses unordered list", () => {
    const doc = parseMarkdown("- Alpha\n- Beta");
    expect(doc.blocks).toHaveLength(2);
    expect(doc.blocks[0].type).toBe("ul-item");
    expect(doc.blocks[0].content).toBe("Alpha");
  });

  it("parses ordered list", () => {
    const doc = parseMarkdown("1. First\n2. Second");
    expect(doc.blocks).toHaveLength(2);
    expect(doc.blocks[0].type).toBe("ol-item");
    expect(doc.blocks[0].content).toBe("First");
  });

  it("parses GFM table", () => {
    const md = "| A | B |\n| --- | --- |\n| 1 | 2 |";
    const doc = parseMarkdown(md);
    expect(doc.blocks).toHaveLength(1);
    expect(doc.blocks[0].type).toBe("table");
    const data = doc.blocks[0].data as any;
    expect(data.headers).toEqual(["A", "B"]);
    expect(data.rows).toEqual([["1", "2"]]);
  });

  it("parses table with bold-only title", () => {
    const md = "**Sales**\n\n| A | B |\n| --- | --- |\n| 1 | 2 |";
    const doc = parseMarkdown(md);
    expect(doc.blocks).toHaveLength(1);
    const data = doc.blocks[0].data as any;
    expect(data.title).toBe("Sales");
  });

  it("parses an image", () => {
    const doc = parseMarkdown("![Alt text](image.jpg)");
    expect(doc.blocks).toHaveLength(1);
    expect(doc.blocks[0].type).toBe("image");
    const data = doc.blocks[0].data as any;
    expect(data.src).toBe("image.jpg");
    expect(data.alt).toBe("Alt text");
  });
});

describe("markdown round-trips", () => {
  it("round-trips a heading", () => {
    const md = "## My Title";
    expect(renderMarkdown(parseMarkdown(md))).toBe(md);
  });

  it("round-trips a paragraph with formatting", () => {
    const md = "This is **bold** and *italic*";
    expect(renderMarkdown(parseMarkdown(md))).toBe(md);
  });

  it("round-trips an unordered list", () => {
    const md = "- Alpha\n- Beta";
    expect(renderMarkdown(parseMarkdown(md))).toBe(md);
  });

  it("round-trips an ordered list", () => {
    const md = "1. First\n2. Second";
    expect(renderMarkdown(parseMarkdown(md))).toBe(md);
  });

  it("round-trips a table", () => {
    const md = "| A | B |\n| --- | --- |\n| 1 | 2 |";
    const result = renderMarkdown(parseMarkdown(md));
    expect(result).toBe(md);
  });

  it("round-trips an image", () => {
    const md = "![Photo](pic.jpg)";
    expect(renderMarkdown(parseMarkdown(md))).toBe(md);
  });

  it("round-trips mixed content", () => {
    const md = "# Title\n\nBody text\n\n- Item A\n- Item B\n\n| X | Y |\n| --- | --- |\n| 1 | 2 |";
    expect(renderMarkdown(parseMarkdown(md))).toBe(md);
  });

  it("HTML → Markdown → HTML preserves structure", () => {
    const html = "<h1>Title</h1>\n<p>Hello <strong>world</strong></p>\n<ul><li>A</li><li>B</li></ul>";
    const doc = parseHTML(html);
    const md = renderMarkdown(doc);
    const doc2 = parseMarkdown(md);
    const html2 = renderHTML(doc2);
    expect(html2).toBe(html);
  });
});
