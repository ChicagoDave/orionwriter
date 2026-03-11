/**
 * OrionWriter — Block-based editor.
 * Each block is a contenteditable region. The editor manages block lifecycle,
 * keyboard navigation, and serialization to/from clean HTML.
 */

import {
  type Block,
  type BlockType,
  type Document,
  type TableData,
  type ImageData,
  createBlock,
  generateId,
  parseHTML,
  renderHTML,
} from "./model.js";
import { Toolbar } from "./toolbar.js";
import { Inserter } from "./inserter.js";

export interface OrionWriterOptions {
  content?: string;
  onChange?: (html: string) => void;
}

const TEXT_BLOCK_TYPES = new Set<BlockType>([
  "paragraph", "h1", "h2", "h3", "h4", "ol-item", "ul-item",
]);

const TYPE_TO_TAG: Record<string, string> = {
  paragraph: "p",
  h1: "h1",
  h2: "h2",
  h3: "h3",
  h4: "h4",
  "ol-item": "li",
  "ul-item": "li",
};

export class OrionWriter {
  private root: HTMLElement;
  private doc: Document;
  private toolbar: Toolbar;
  private inserter: Inserter;
  private options: OrionWriterOptions;
  private container: HTMLDivElement;
  private changeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(element: HTMLElement, options: OrionWriterOptions = {}) {
    this.root = element;
    this.options = options;
    this.root.classList.add("ow-root");

    // Parse initial content
    this.doc = parseHTML(options.content || "");

    // Toolbar
    this.toolbar = new Toolbar(this.root, {
      onFormat: (cmd) => this.execFormat(cmd),
      onBlockType: (type) => this.convertCurrentBlock(type),
    });

    // Editor container
    this.container = document.createElement("div");
    this.container.className = "ow-editor";
    this.root.appendChild(this.container);

    // Block inserter
    this.inserter = new Inserter(this.container, {
      onInsert: (type, afterId) => this.insertBlock(type, afterId),
    });

    // Keyboard shortcuts
    this.container.addEventListener("keydown", (e) => this.handleKeydown(e));

    // Track selection changes for toolbar state
    document.addEventListener("selectionchange", () => this.onSelectionChange());

    // Render initial state
    this.render();
  }

  // ─── Public API ──────────────────────────────────────────────────

  getHTML(): string {
    this.syncAllBlocks();
    return renderHTML(this.doc);
  }

  setHTML(html: string): void {
    this.doc = parseHTML(html || "");
    this.render();
  }

  // ─── Rendering ───────────────────────────────────────────────────

  private render(): void {
    this.container.innerHTML = "";

    for (const block of this.doc.blocks) {
      const wrapper = this.createBlockElement(block);
      this.container.appendChild(wrapper);
    }

    this.inserter.update(this.doc.blocks);
  }

  private createBlockElement(block: Block): HTMLDivElement {
    const wrapper = document.createElement("div");
    wrapper.className = `ow-block ow-block-${block.type}`;
    wrapper.dataset.blockId = block.id;

    if (TEXT_BLOCK_TYPES.has(block.type)) {
      const tag = TYPE_TO_TAG[block.type] || "p";
      const el = document.createElement(tag);
      el.className = "ow-editable";
      el.setAttribute("contenteditable", "true");
      el.innerHTML = block.content || "";
      el.dataset.placeholder = block.type === "paragraph" ? "Type something..." : "";
      el.addEventListener("input", () => this.onBlockInput(block.id));
      el.addEventListener("focus", () => this.onBlockFocus(block));
      wrapper.appendChild(el);
    } else if (block.type === "table") {
      wrapper.appendChild(this.createTableElement(block));
    } else if (block.type === "image") {
      wrapper.appendChild(this.createImageElement(block));
    }

    return wrapper;
  }

  private createTableElement(block: Block): HTMLDivElement {
    const data = (block.data as TableData) || { headers: ["Column 1", "Column 2"], rows: [["", ""]] };
    const wrap = document.createElement("div");
    wrap.className = "ow-table-wrap";

    // Title input
    const titleInput = document.createElement("input");
    titleInput.type = "text";
    titleInput.className = "ow-table-title";
    titleInput.placeholder = "Table title (optional)";
    titleInput.value = data.title || "";
    titleInput.addEventListener("input", () => {
      const td = this.getBlockData(block.id) as TableData;
      td.title = titleInput.value || undefined;
      this.emitChange();
    });
    wrap.appendChild(titleInput);

    const table = document.createElement("table");
    table.className = "ow-table";

    // Header row
    const thead = document.createElement("thead");
    const headerRow = document.createElement("tr");
    for (let c = 0; c < data.headers.length; c++) {
      const th = document.createElement("th");
      th.setAttribute("contenteditable", "true");
      th.innerHTML = data.headers[c] || "";
      th.addEventListener("input", () => {
        const td = this.getBlockData(block.id) as TableData;
        td.headers[c] = th.innerHTML;
        this.emitChange();
      });
      headerRow.appendChild(th);
    }
    thead.appendChild(headerRow);
    table.appendChild(thead);

    // Body rows
    const tbody = document.createElement("tbody");
    for (let r = 0; r < data.rows.length; r++) {
      const tr = document.createElement("tr");
      for (let c = 0; c < data.headers.length; c++) {
        const td = document.createElement("td");
        td.setAttribute("contenteditable", "true");
        td.innerHTML = data.rows[r]?.[c] || "";
        td.addEventListener("input", () => {
          const tableData = this.getBlockData(block.id) as TableData;
          if (!tableData.rows[r]) tableData.rows[r] = [];
          tableData.rows[r][c] = td.innerHTML;
          this.emitChange();
        });
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    wrap.appendChild(table);

    // Add row button
    const addRow = document.createElement("button");
    addRow.type = "button";
    addRow.className = "ow-table-add-row";
    addRow.textContent = "+ Row";
    addRow.addEventListener("click", () => {
      const td = this.getBlockData(block.id) as TableData;
      td.rows.push(new Array(td.headers.length).fill(""));
      this.render();
      this.emitChange();
    });
    wrap.appendChild(addRow);

    // Add column button
    const addCol = document.createElement("button");
    addCol.type = "button";
    addCol.className = "ow-table-add-col";
    addCol.textContent = "+ Column";
    addCol.addEventListener("click", () => {
      const td = this.getBlockData(block.id) as TableData;
      td.headers.push(`Column ${td.headers.length + 1}`);
      for (const row of td.rows) {
        row.push("");
      }
      this.render();
      this.emitChange();
    });
    wrap.appendChild(addCol);

    return wrap;
  }

  private createImageElement(block: Block): HTMLDivElement {
    const data = (block.data as ImageData) || { src: "", alt: "", align: "center" };
    const wrap = document.createElement("div");
    wrap.className = `ow-image-wrap ow-img-${data.align}`;

    // Image preview
    if (data.src) {
      const img = document.createElement("img");
      img.src = data.src;
      img.alt = data.alt || "";
      img.className = "ow-image-preview";
      wrap.appendChild(img);
    }

    // Controls
    const controls = document.createElement("div");
    controls.className = "ow-image-controls";

    const srcInput = document.createElement("input");
    srcInput.type = "text";
    srcInput.className = "ow-image-src";
    srcInput.placeholder = "Image URL";
    srcInput.value = data.src;
    srcInput.addEventListener("change", () => {
      const d = this.getBlockData(block.id) as ImageData;
      d.src = srcInput.value;
      this.render();
      this.emitChange();
    });
    controls.appendChild(srcInput);

    const altInput = document.createElement("input");
    altInput.type = "text";
    altInput.className = "ow-image-alt";
    altInput.placeholder = "Alt text";
    altInput.value = data.alt;
    altInput.addEventListener("change", () => {
      const d = this.getBlockData(block.id) as ImageData;
      d.alt = altInput.value;
      this.emitChange();
    });
    controls.appendChild(altInput);

    // Alignment buttons
    const alignWrap = document.createElement("div");
    alignWrap.className = "ow-image-align";
    for (const a of ["left", "center", "right"] as const) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = a.charAt(0).toUpperCase() + a.slice(1);
      btn.className = `ow-align-btn${data.align === a ? " ow-align-active" : ""}`;
      btn.addEventListener("click", () => {
        const d = this.getBlockData(block.id) as ImageData;
        d.align = a;
        this.render();
        this.emitChange();
      });
      alignWrap.appendChild(btn);
    }
    controls.appendChild(alignWrap);
    wrap.appendChild(controls);

    return wrap;
  }

  // ─── Block operations ────────────────────────────────────────────

  private insertBlock(type: BlockType, afterId: string | null): void {
    const block = createBlock(type);

    // Set default data for complex blocks
    if (type === "table") {
      block.data = {
        headers: ["Column 1", "Column 2", "Column 3"],
        rows: [["", "", ""]],
      } as TableData;
    } else if (type === "image") {
      block.data = { src: "", alt: "", align: "center" } as ImageData;
    }

    if (afterId === null) {
      this.doc.blocks.unshift(block);
    } else {
      const idx = this.doc.blocks.findIndex((b) => b.id === afterId);
      this.doc.blocks.splice(idx + 1, 0, block);
    }

    this.render();
    this.emitChange();

    // Focus the new block if it's a text block
    if (TEXT_BLOCK_TYPES.has(type)) {
      requestAnimationFrame(() => {
        const el = this.container.querySelector(
          `[data-block-id="${block.id}"] .ow-editable`
        ) as HTMLElement;
        if (el) el.focus();
      });
    }
  }

  private deleteBlock(id: string): void {
    const idx = this.doc.blocks.findIndex((b) => b.id === id);
    if (idx < 0) return;

    // Never delete the last block
    if (this.doc.blocks.length <= 1) {
      this.doc.blocks[0].content = "";
      this.doc.blocks[0].type = "paragraph";
      this.render();
      this.emitChange();
      return;
    }

    this.doc.blocks.splice(idx, 1);
    this.render();
    this.emitChange();

    // Focus previous block
    const focusIdx = Math.max(0, idx - 1);
    requestAnimationFrame(() => {
      const block = this.doc.blocks[focusIdx];
      if (block) this.focusBlock(block.id, "end");
    });
  }

  private splitBlock(id: string): void {
    const idx = this.doc.blocks.findIndex((b) => b.id === id);
    if (idx < 0) return;
    const block = this.doc.blocks[idx];
    if (!TEXT_BLOCK_TYPES.has(block.type)) return;

    // Sync current content from DOM
    this.syncBlock(id);

    const el = this.getEditable(id);
    if (!el) return;

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    range.deleteContents();

    // Get content before and after cursor
    const beforeRange = document.createRange();
    beforeRange.selectNodeContents(el);
    beforeRange.setEnd(range.startContainer, range.startOffset);

    const afterRange = document.createRange();
    afterRange.selectNodeContents(el);
    afterRange.setStart(range.startContainer, range.startOffset);

    const beforeFrag = beforeRange.cloneContents();
    const afterFrag = afterRange.cloneContents();

    const tempBefore = document.createElement("div");
    tempBefore.appendChild(beforeFrag);
    const tempAfter = document.createElement("div");
    tempAfter.appendChild(afterFrag);

    // Update current block with content before cursor
    block.content = tempBefore.innerHTML;

    // New block type: same for list items, paragraph for headings
    const newType: BlockType =
      block.type === "ol-item" || block.type === "ul-item"
        ? block.type
        : "paragraph";

    // Create new block with content after cursor
    const newBlock = createBlock(newType, tempAfter.innerHTML);
    this.doc.blocks.splice(idx + 1, 0, newBlock);

    this.render();
    this.emitChange();

    // Focus new block at start
    requestAnimationFrame(() => {
      this.focusBlock(newBlock.id, "start");
    });
  }

  private mergeWithPrevious(id: string): void {
    const idx = this.doc.blocks.findIndex((b) => b.id === id);
    if (idx <= 0) return;

    const current = this.doc.blocks[idx];
    const prev = this.doc.blocks[idx - 1];

    if (!TEXT_BLOCK_TYPES.has(current.type) || !TEXT_BLOCK_TYPES.has(prev.type)) return;

    this.syncBlock(id);
    this.syncBlock(prev.id);

    // If current block is empty list item, convert to paragraph
    if ((current.type === "ol-item" || current.type === "ul-item") && !current.content.trim()) {
      current.type = "paragraph";
      this.render();
      this.emitChange();
      requestAnimationFrame(() => this.focusBlock(current.id, "start"));
      return;
    }

    const prevContent = prev.content;
    prev.content = prevContent + current.content;
    this.doc.blocks.splice(idx, 1);

    this.render();
    this.emitChange();

    // Place cursor at the merge point
    requestAnimationFrame(() => {
      const el = this.getEditable(prev.id);
      if (!el) return;

      // Find the merge point by setting up a temporary marker
      const temp = document.createElement("div");
      temp.innerHTML = prevContent;
      const offset = temp.childNodes.length;

      const sel = window.getSelection();
      if (!sel) return;
      const range = document.createRange();

      if (el.childNodes.length >= offset && offset > 0) {
        const targetNode = el.childNodes[offset - 1];
        if (targetNode.nodeType === Node.TEXT_NODE) {
          range.setStart(targetNode, targetNode.textContent?.length || 0);
        } else {
          range.setStartAfter(targetNode);
        }
      } else {
        range.setStart(el, Math.min(offset, el.childNodes.length));
      }
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    });
  }

  private convertCurrentBlock(type: BlockType): void {
    const block = this.getActiveBlock();
    if (!block) return;
    if (!TEXT_BLOCK_TYPES.has(block.type) || !TEXT_BLOCK_TYPES.has(type)) return;

    this.syncBlock(block.id);
    block.type = type;
    this.render();
    this.emitChange();

    requestAnimationFrame(() => this.focusBlock(block.id, "end"));
  }

  // ─── Keyboard handling ───────────────────────────────────────────

  private handleKeydown(e: KeyboardEvent): void {
    const block = this.getActiveBlock();
    if (!block) return;

    // Enter — split block
    if (e.key === "Enter" && !e.shiftKey && TEXT_BLOCK_TYPES.has(block.type)) {
      e.preventDefault();
      this.splitBlock(block.id);
      return;
    }

    // Backspace at start — merge with previous
    if (e.key === "Backspace" && TEXT_BLOCK_TYPES.has(block.type)) {
      if (this.isCursorAtStart(block.id)) {
        e.preventDefault();
        this.mergeWithPrevious(block.id);
        return;
      }
    }

    // Delete at end — merge next into current
    if (e.key === "Delete" && TEXT_BLOCK_TYPES.has(block.type)) {
      if (this.isCursorAtEnd(block.id)) {
        const idx = this.doc.blocks.findIndex((b) => b.id === block.id);
        const next = this.doc.blocks[idx + 1];
        if (next && TEXT_BLOCK_TYPES.has(next.type)) {
          e.preventDefault();
          this.mergeWithPrevious(next.id);
          return;
        }
      }
    }

    // Keyboard shortcuts for formatting
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      if (e.key === "b") {
        e.preventDefault();
        this.execFormat("bold");
        return;
      }
      if (e.key === "i") {
        e.preventDefault();
        this.execFormat("italic");
        return;
      }
      if (e.key === "x" && e.shiftKey) {
        e.preventDefault();
        this.execFormat("strikeThrough");
        return;
      }
    }
  }

  // ─── Formatting ──────────────────────────────────────────────────

  private execFormat(command: string): void {
    document.execCommand(command, false);
    this.toolbar.updateFormatState();
    this.emitChange();
  }

  // ─── DOM helpers ─────────────────────────────────────────────────

  private getEditable(blockId: string): HTMLElement | null {
    return this.container.querySelector(
      `[data-block-id="${blockId}"] .ow-editable`
    );
  }

  private focusBlock(blockId: string, position: "start" | "end"): void {
    const el = this.getEditable(blockId);
    if (!el) return;
    el.focus();

    const sel = window.getSelection();
    if (!sel) return;
    const range = document.createRange();

    if (position === "start") {
      range.setStart(el, 0);
    } else {
      range.selectNodeContents(el);
      range.collapse(false);
    }
    range.collapse(position === "start");
    sel.removeAllRanges();
    sel.addRange(range);
  }

  private getActiveBlock(): Block | null {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;

    let node = sel.anchorNode;
    while (node && node !== this.container) {
      if (node instanceof HTMLElement && node.dataset.blockId) {
        const blockId = node.dataset.blockId;
        return this.doc.blocks.find((b) => b.id === blockId) || null;
      }
      node = node.parentNode;
    }
    // Fallback: check if we're inside an editable
    node = sel.anchorNode;
    while (node && node !== this.container) {
      if (node instanceof HTMLElement && node.classList.contains("ow-editable")) {
        const wrapper = node.closest("[data-block-id]") as HTMLElement;
        if (wrapper) {
          return this.doc.blocks.find((b) => b.id === wrapper.dataset.blockId) || null;
        }
      }
      node = node.parentNode;
    }
    return null;
  }

  private isCursorAtStart(blockId: string): boolean {
    const el = this.getEditable(blockId);
    if (!el) return false;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return false;
    const range = sel.getRangeAt(0);
    if (!range.collapsed) return false;

    const testRange = document.createRange();
    testRange.selectNodeContents(el);
    testRange.setEnd(range.startContainer, range.startOffset);
    return testRange.toString().length === 0;
  }

  private isCursorAtEnd(blockId: string): boolean {
    const el = this.getEditable(blockId);
    if (!el) return false;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return false;
    const range = sel.getRangeAt(0);
    if (!range.collapsed) return false;

    const testRange = document.createRange();
    testRange.selectNodeContents(el);
    testRange.setStart(range.endContainer, range.endOffset);
    return testRange.toString().length === 0;
  }

  private getBlockData(blockId: string): TableData | ImageData | undefined {
    const block = this.doc.blocks.find((b) => b.id === blockId);
    return block?.data as TableData | ImageData | undefined;
  }

  // ─── Sync & events ──────────────────────────────────────────────

  private syncBlock(blockId: string): void {
    const block = this.doc.blocks.find((b) => b.id === blockId);
    if (!block || !TEXT_BLOCK_TYPES.has(block.type)) return;
    const el = this.getEditable(blockId);
    if (el) block.content = el.innerHTML;
  }

  private syncAllBlocks(): void {
    for (const block of this.doc.blocks) {
      if (TEXT_BLOCK_TYPES.has(block.type)) {
        const el = this.getEditable(block.id);
        if (el) block.content = el.innerHTML;
      }
    }
  }

  private onBlockInput(blockId: string): void {
    this.syncBlock(blockId);
    this.emitChange();
  }

  private onBlockFocus(block: Block): void {
    this.toolbar.setActiveBlockType(block.type);
  }

  private onSelectionChange(): void {
    const block = this.getActiveBlock();
    if (block) {
      this.toolbar.setActiveBlockType(block.type);
      this.toolbar.updateFormatState();
    }
  }

  private emitChange(): void {
    if (!this.options.onChange) return;
    if (this.changeTimer) clearTimeout(this.changeTimer);
    this.changeTimer = setTimeout(() => {
      this.syncAllBlocks();
      this.options.onChange!(renderHTML(this.doc));
    }, 300);
  }
}
