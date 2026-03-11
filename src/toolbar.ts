/**
 * OrionWriter — Inline formatting toolbar.
 * Appears above the current selection when text is selected.
 */

import type { BlockType } from "./model.js";

export interface ToolbarOptions {
  onFormat: (command: string) => void;
  onBlockType: (type: BlockType) => void;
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
];

export class Toolbar {
  private el: HTMLDivElement;
  private options: ToolbarOptions;
  private select: HTMLSelectElement;

  constructor(container: HTMLElement, options: ToolbarOptions) {
    this.options = options;
    this.el = document.createElement("div");
    this.el.className = "ow-toolbar";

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

  get element(): HTMLDivElement {
    return this.el;
  }
}
