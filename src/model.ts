/**
 * OrionWriter — Block document model and HTML serializer.
 */

export type BlockType =
  | "paragraph"
  | "h1"
  | "h2"
  | "h3"
  | "h4"
  | "ol-item"
  | "ul-item"
  | "table"
  | "image";

export interface Block {
  id: string;
  type: BlockType;
  /** HTML content for text blocks (paragraph, headings, list items) */
  content: string;
  /** Structured data for complex blocks (table, image) */
  data?: TableData | ImageData;
}

export interface TableData {
  headers: string[];
  rows: string[][];
  title?: string;
  /** Cell background colors, keyed as "row,col" */
  cellStyles?: Record<string, string>;
}

export interface ImageData {
  src: string;
  alt: string;
  align: "left" | "center" | "right";
}

export interface Document {
  blocks: Block[];
}

let idCounter = 0;

export function generateId(): string {
  return `ow-${Date.now().toString(36)}-${(idCounter++).toString(36)}`;
}

// ─── Block tag mapping ───────────────────────────────────────────────

const BLOCK_TAG_TO_TYPE: Record<string, BlockType> = {
  P: "paragraph",
  H1: "h1",
  H2: "h2",
  H3: "h3",
  H4: "h4",
};

const TYPE_TO_TAG: Record<string, string> = {
  paragraph: "p",
  h1: "h1",
  h2: "h2",
  h3: "h3",
  h4: "h4",
};

// ─── Parse HTML → Document ───────────────────────────────────────────

export function parseHTML(html: string): Document {
  if (!html || !html.trim()) {
    return { blocks: [createBlock("paragraph")] };
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");
  const blocks: Block[] = [];

  for (const node of Array.from(doc.body.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent?.trim();
      if (text) {
        blocks.push(createBlock("paragraph", text));
      }
      continue;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const el = node as HTMLElement;
    const tag = el.tagName;

    // Simple block tags: p, h1-h4
    if (BLOCK_TAG_TO_TYPE[tag]) {
      blocks.push(createBlock(BLOCK_TAG_TO_TYPE[tag], el.innerHTML));
      continue;
    }

    // Ordered list
    if (tag === "OL") {
      for (const li of Array.from(el.querySelectorAll(":scope > li"))) {
        blocks.push(createBlock("ol-item", (li as HTMLElement).innerHTML));
      }
      continue;
    }

    // Unordered list
    if (tag === "UL") {
      for (const li of Array.from(el.querySelectorAll(":scope > li"))) {
        blocks.push(createBlock("ul-item", (li as HTMLElement).innerHTML));
      }
      continue;
    }

    // Table
    if (tag === "TABLE") {
      blocks.push(parseTableElement(el));
      continue;
    }

    // Image (standalone or wrapped in figure)
    if (tag === "IMG") {
      blocks.push(parseImageElement(el as HTMLImageElement));
      continue;
    }

    if (tag === "FIGURE") {
      const img = el.querySelector("img");
      if (img) {
        blocks.push(parseImageElement(img, el));
        continue;
      }
    }

    // Fallback: treat unknown block elements as paragraphs
    blocks.push(createBlock("paragraph", el.innerHTML));
  }

  if (blocks.length === 0) {
    blocks.push(createBlock("paragraph"));
  }

  return { blocks };
}

function parseTableElement(el: HTMLElement): Block {
  const headers: string[] = [];
  const rows: string[][] = [];
  let title: string | undefined;

  const caption = el.querySelector("caption");
  if (caption) {
    title = caption.textContent?.trim();
  }

  const thead = el.querySelector("thead");
  if (thead) {
    const headerCells = thead.querySelectorAll("th, td");
    for (const cell of Array.from(headerCells)) {
      headers.push((cell as HTMLElement).innerHTML);
    }
  }

  const cellStyles: Record<string, string> = {};
  const tbody = el.querySelector("tbody") || el;
  const trs = tbody.querySelectorAll(":scope > tr");
  let rowIdx = 0;
  for (const tr of Array.from(trs)) {
    // Skip header rows in tbody
    if (tr.closest("thead")) continue;
    const row: string[] = [];
    let colIdx = 0;
    for (const cell of Array.from(tr.querySelectorAll("td, th"))) {
      row.push((cell as HTMLElement).innerHTML);
      const bg = (cell as HTMLElement).style.backgroundColor;
      if (bg) cellStyles[`${rowIdx},${colIdx}`] = bg;
      colIdx++;
    }
    if (row.length > 0) {
      rows.push(row);
      rowIdx++;
    }
  }

  // If no thead but first row has th elements, treat as header
  if (headers.length === 0 && rows.length > 0) {
    const firstTr = el.querySelector("tr");
    if (firstTr) {
      const ths = firstTr.querySelectorAll("th");
      if (ths.length > 0) {
        for (const th of Array.from(ths)) {
          headers.push((th as HTMLElement).innerHTML);
        }
        rows.shift();
      }
    }
  }

  const data: TableData = { headers, rows };
  if (title) data.title = title;
  if (Object.keys(cellStyles).length > 0) data.cellStyles = cellStyles;

  return { id: generateId(), type: "table", content: "", data };
}

function parseImageElement(img: HTMLImageElement, figure?: HTMLElement): Block {
  const src = img.getAttribute("src") || "";
  const alt = img.getAttribute("alt") || "";

  let align: ImageData["align"] = "center";
  const container = figure || img;
  const cls = container.className || "";
  if (cls.includes("img-left") || img.style.cssFloat === "left") {
    align = "left";
  } else if (cls.includes("img-right") || img.style.cssFloat === "right") {
    align = "right";
  }

  const data: ImageData = { src, alt, align };
  return { id: generateId(), type: "image", content: "", data };
}

// ─── Render Document → HTML ──────────────────────────────────────────

export function renderHTML(doc: Document): string {
  const parts: string[] = [];
  let i = 0;

  while (i < doc.blocks.length) {
    const block = doc.blocks[i];

    // Group consecutive list items
    if (block.type === "ol-item" || block.type === "ul-item") {
      const listType = block.type;
      const tag = listType === "ol-item" ? "ol" : "ul";
      const items: string[] = [];
      while (i < doc.blocks.length && doc.blocks[i].type === listType) {
        items.push(`<li>${doc.blocks[i].content}</li>`);
        i++;
      }
      parts.push(`<${tag}>${items.join("")}</${tag}>`);
      continue;
    }

    // Simple text blocks
    if (TYPE_TO_TAG[block.type]) {
      const tag = TYPE_TO_TAG[block.type];
      parts.push(`<${tag}>${block.content}</${tag}>`);
      i++;
      continue;
    }

    // Table
    if (block.type === "table" && block.data) {
      parts.push(renderTable(block.data as TableData));
      i++;
      continue;
    }

    // Image
    if (block.type === "image" && block.data) {
      parts.push(renderImage(block.data as ImageData));
      i++;
      continue;
    }

    i++;
  }

  return parts.join("\n");
}

function renderTable(data: TableData): string {
  let html = "<table>";
  if (data.title) {
    html += `<caption>${data.title}</caption>`;
  }
  if (data.headers.length > 0) {
    html += "<thead><tr>";
    for (const h of data.headers) {
      html += `<th>${h}</th>`;
    }
    html += "</tr></thead>";
  }
  if (data.rows.length > 0) {
    html += "<tbody>";
    for (let r = 0; r < data.rows.length; r++) {
      html += "<tr>";
      for (let c = 0; c < data.rows[r].length; c++) {
        const bg = data.cellStyles?.[`${r},${c}`];
        html += bg
          ? `<td style="background-color:${escapeAttr(bg)}">${data.rows[r][c]}</td>`
          : `<td>${data.rows[r][c]}</td>`;
      }
      html += "</tr>";
    }
    html += "</tbody>";
  }
  html += "</table>";
  return html;
}

function renderImage(data: ImageData): string {
  const cls = `img-${data.align}`;
  const altAttr = data.alt ? ` alt="${escapeAttr(data.alt)}"` : ' alt=""';
  return `<figure class="${cls}"><img src="${escapeAttr(data.src)}"${altAttr}></figure>`;
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// ─── Render Document → Markdown ──────────────────────────────────────

export function renderMarkdown(doc: Document): string {
  const parts: string[] = [];
  let i = 0;

  while (i < doc.blocks.length) {
    const block = doc.blocks[i];

    // Headings
    if (block.type === "h1" || block.type === "h2" || block.type === "h3" || block.type === "h4") {
      const level = parseInt(block.type[1]);
      parts.push(`${"#".repeat(level)} ${htmlToMarkdownInline(block.content)}`);
      parts.push("");
      i++;
      continue;
    }

    // Paragraph
    if (block.type === "paragraph") {
      parts.push(htmlToMarkdownInline(block.content));
      parts.push("");
      i++;
      continue;
    }

    // Ordered list — group consecutive items
    if (block.type === "ol-item") {
      let num = 1;
      while (i < doc.blocks.length && doc.blocks[i].type === "ol-item") {
        parts.push(`${num}. ${htmlToMarkdownInline(doc.blocks[i].content)}`);
        num++;
        i++;
      }
      parts.push("");
      continue;
    }

    // Unordered list — group consecutive items
    if (block.type === "ul-item") {
      while (i < doc.blocks.length && doc.blocks[i].type === "ul-item") {
        parts.push(`- ${htmlToMarkdownInline(doc.blocks[i].content)}`);
        i++;
      }
      parts.push("");
      continue;
    }

    // Table
    if (block.type === "table" && block.data) {
      parts.push(renderMarkdownTable(block.data as TableData));
      parts.push("");
      i++;
      continue;
    }

    // Image
    if (block.type === "image" && block.data) {
      const d = block.data as ImageData;
      parts.push(`![${d.alt}](${d.src})`);
      parts.push("");
      i++;
      continue;
    }

    i++;
  }

  return parts.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function htmlToMarkdownInline(html: string): string {
  let md = html;
  md = md.replace(/<(strong|b)>([\s\S]*?)<\/\1>/gi, "**$2**");
  md = md.replace(/<(em|i)>([\s\S]*?)<\/\1>/gi, "*$2*");
  md = md.replace(/<(s|del|strike)>([\s\S]*?)<\/\1>/gi, "~~$2~~");
  md = md.replace(/<font[^>]*>([\s\S]*?)<\/font>/gi, "$1");
  md = md.replace(/<br\s*\/?>/gi, "  \n");
  md = md.replace(/<[^>]+>/g, "");
  md = md.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"');
  return md;
}

function renderMarkdownTable(data: TableData): string {
  const lines: string[] = [];

  if (data.title) {
    lines.push(`**${htmlToMarkdownInline(data.title)}**`);
    lines.push("");
  }

  const headers = data.headers.map(h => htmlToMarkdownInline(h).replace(/\|/g, "\\|"));
  lines.push("| " + headers.join(" | ") + " |");
  lines.push("| " + headers.map(() => "---").join(" | ") + " |");

  for (const row of data.rows) {
    const cells = row.map(c => htmlToMarkdownInline(c).replace(/\|/g, "\\|"));
    lines.push("| " + cells.join(" | ") + " |");
  }

  return lines.join("\n");
}

// ─── Parse Markdown → Document ───────────────────────────────────────

export function parseMarkdown(md: string): Document {
  if (!md || !md.trim()) {
    return { blocks: [createBlock("paragraph")] };
  }

  const blocks: Block[] = [];
  const lines = md.split("\n");
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();

    if (!trimmed) { i++; continue; }

    // Heading
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      blocks.push(createBlock(`h${level}` as BlockType, markdownInlineToHtml(headingMatch[2])));
      i++;
      continue;
    }

    // Unordered list
    if (/^[-*+]\s/.test(trimmed)) {
      while (i < lines.length && /^[-*+]\s/.test(lines[i].trim())) {
        const content = lines[i].trim().replace(/^[-*+]\s+/, "");
        blocks.push(createBlock("ul-item", markdownInlineToHtml(content)));
        i++;
      }
      continue;
    }

    // Ordered list
    if (/^\d+\.\s/.test(trimmed)) {
      while (i < lines.length && /^\d+\.\s/.test(lines[i].trim())) {
        const content = lines[i].trim().replace(/^\d+\.\s+/, "");
        blocks.push(createBlock("ol-item", markdownInlineToHtml(content)));
        i++;
      }
      continue;
    }

    // GFM table
    if (trimmed.startsWith("|") && i + 1 < lines.length &&
        /^\|[\s\-:|]+\|$/.test(lines[i + 1].trim())) {
      const headerCells = trimmed.split("|").slice(1, -1).map(c => markdownInlineToHtml(c.trim()));
      i += 2;

      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        const cells = lines[i].trim().split("|").slice(1, -1).map(c => markdownInlineToHtml(c.trim()));
        if (cells.length > 0) rows.push(cells);
        i++;
      }

      // Check if previous block is a bold-only paragraph (table title)
      let title: string | undefined;
      if (blocks.length > 0) {
        const prev = blocks[blocks.length - 1];
        if (prev.type === "paragraph") {
          const m = prev.content.match(/^<strong>(.+)<\/strong>$/);
          if (m) {
            title = m[1];
            blocks.pop();
          }
        }
      }

      const data: TableData = { headers: headerCells, rows };
      if (title) data.title = title;
      blocks.push({ id: generateId(), type: "table", content: "", data });
      continue;
    }

    // Image
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch) {
      const data: ImageData = { src: imgMatch[2], alt: imgMatch[1], align: "center" };
      blocks.push({ id: generateId(), type: "image", content: "", data });
      i++;
      continue;
    }

    // Paragraph
    blocks.push(createBlock("paragraph", markdownInlineToHtml(trimmed)));
    i++;
  }

  if (blocks.length === 0) {
    blocks.push(createBlock("paragraph"));
  }

  return { blocks };
}

function markdownInlineToHtml(md: string): string {
  let html = md;
  html = html.replace(/\*\*\*(.+?)\*\*\*/g, "<strong><em>$1</em></strong>");
  html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/\*(.+?)\*/g, "<em>$1</em>");
  html = html.replace(/~~(.+?)~~/g, "<s>$1</s>");
  return html;
}

// ─── Helpers ─────────────────────────────────────────────────────────

export function createBlock(type: BlockType, content = ""): Block {
  return { id: generateId(), type, content };
}

export function cloneDocument(doc: Document): Document {
  return JSON.parse(JSON.stringify(doc));
}
