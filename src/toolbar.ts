/**
 * OrionWriter — Inline formatting toolbar.
 * Appears above the current selection when text is selected.
 */

import type { BlockType } from "./model.js";

export interface ToolbarOptions {
  onFormat: (command: string) => void;
  onBlockType: (type: BlockType) => void;
  onFont: (fontFamily: string) => void;
  onInsertTable: () => void;
  onToggleMarkdown: () => void;
  onUndo: () => void;
}

const INLINE_BUTTONS = [
  { label: "B", command: "bold", title: "Bold (Ctrl+B)", className: "ow-tb-bold" },
  { label: "I", command: "italic", title: "Italic (Ctrl+I)", className: "ow-tb-italic" },
  { label: "S", command: "strikeThrough", title: "Strikethrough (Ctrl+Shift+X)", className: "ow-tb-strike" },
] as const;

const BLOCK_TYPES: { label: string; type: BlockType }[] = [
  { label: "Paragraph", type: "paragraph" },
  { label: "Heading 1", type: "h1" },
  { label: "Heading 2", type: "h2" },
  { label: "Heading 3", type: "h3" },
  { label: "Heading 4", type: "h4" },
  { label: "Ordered List", type: "ol-item" },
  { label: "Bulleted List", type: "ul-item" },
];

export class Toolbar {
  private el: HTMLDivElement;
  private options: ToolbarOptions;
  private select: HTMLSelectElement;
  private mdBtn: HTMLButtonElement;

  constructor(container: HTMLElement, options: ToolbarOptions) {
    this.options = options;
    this.el = document.createElement("div");
    this.el.className = "ow-toolbar";

    // Undo button
    const undoBtn = document.createElement("button");
    undoBtn.type = "button";
    undoBtn.className = "ow-tb-btn ow-tb-undo";
    undoBtn.textContent = "\u21A9 Undo";
    undoBtn.title = "Undo to last save";
    undoBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      this.options.onUndo();
    });
    this.el.appendChild(undoBtn);

    const sepUndo = document.createElement("span");
    sepUndo.className = "ow-tb-sep";
    this.el.appendChild(sepUndo);

    // Block type selector
    this.select = document.createElement("select");
    this.select.className = "ow-tb-select";
    this.select.title = "Block type";
    for (const bt of BLOCK_TYPES) {
      const opt = document.createElement("option");
      opt.value = bt.type;
      opt.textContent = bt.label;
      this.select.appendChild(opt);
    }
    this.select.addEventListener("change", () => {
      this.options.onBlockType(this.select.value as BlockType);
    });
    this.el.appendChild(this.select);

    // Separator
    const sep = document.createElement("span");
    sep.className = "ow-tb-sep";
    this.el.appendChild(sep);

    // Inline format buttons
    for (const btn of INLINE_BUTTONS) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `ow-tb-btn ${btn.className}`;
      button.textContent = btn.label;
      button.title = btn.title;
      button.addEventListener("mousedown", (e) => {
        e.preventDefault(); // prevent losing selection
        this.options.onFormat(btn.command);
      });
      this.el.appendChild(button);
    }

    // Separator
    const sep2 = document.createElement("span");
    sep2.className = "ow-tb-sep";
    this.el.appendChild(sep2);

    // Font selector
    const fontSelect = document.createElement("select");
    fontSelect.className = "ow-tb-select ow-tb-font";
    fontSelect.title = "Font family";
    for (const f of [
      { label: "Sans-serif", value: "system-ui, -apple-system, sans-serif" },
      { label: "Serif", value: "Georgia, Times New Roman, serif" },
    ]) {
      const opt = document.createElement("option");
      opt.value = f.value;
      opt.textContent = f.label;
      fontSelect.appendChild(opt);
    }
    fontSelect.addEventListener("change", () => {
      this.options.onFont(fontSelect.value);
    });
    this.el.appendChild(fontSelect);

    // Separator
    const sep3 = document.createElement("span");
    sep3.className = "ow-tb-sep";
    this.el.appendChild(sep3);

    // Table insert button
    const tableBtn = document.createElement("button");
    tableBtn.type = "button";
    tableBtn.className = "ow-tb-btn ow-tb-table";
    tableBtn.textContent = "\u229E Table";
    tableBtn.title = "Insert table";
    tableBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      this.options.onInsertTable();
    });
    this.el.appendChild(tableBtn);

    // Separator
    const sep4 = document.createElement("span");
    sep4.className = "ow-tb-sep";
    this.el.appendChild(sep4);

    // Markdown toggle button
    this.mdBtn = document.createElement("button");
    this.mdBtn.type = "button";
    this.mdBtn.className = "ow-tb-btn ow-tb-md";
    this.mdBtn.textContent = "MD";
    this.mdBtn.title = "Toggle Markdown view";
    this.mdBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      this.options.onToggleMarkdown();
    });
    this.el.appendChild(this.mdBtn);

    container.appendChild(this.el);
  }

  setActiveBlockType(type: BlockType): void {
    const idx = BLOCK_TYPES.findIndex((bt) => bt.type === type);
    if (idx >= 0) {
      this.select.selectedIndex = idx;
    }
  }

  updateFormatState(): void {
    for (const btn of INLINE_BUTTONS) {
      const el = this.el.querySelector(`.${btn.className}`) as HTMLElement;
      if (el) {
        const active = document.queryCommandState(btn.command);
        el.classList.toggle("ow-tb-active", active);
      }
    }
  }

  setMarkdownMode(active: boolean): void {
    this.mdBtn.classList.toggle("ow-tb-active", active);
  }

  get element(): HTMLDivElement {
    return this.el;
  }
}
