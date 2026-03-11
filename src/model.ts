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

  const tbody = el.querySelector("tbody") || el;
  const trs = tbody.querySelectorAll(":scope > tr");
  for (const tr of Array.from(trs)) {
    // Skip header rows in tbody
    if (tr.closest("thead")) continue;
    const row: string[] = [];
    for (const cell of Array.from(tr.querySelectorAll("td, th"))) {
      row.push((cell as HTMLElement).innerHTML);
    }
    if (row.length > 0) rows.push(row);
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
    for (const row of data.rows) {
      html += "<tr>";
      for (const cell of row) {
        html += `<td>${cell}</td>`;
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

// ─── Helpers ─────────────────────────────────────────────────────────

export function createBlock(type: BlockType, content = ""): Block {
  return { id: generateId(), type, content };
}
