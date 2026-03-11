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
  cloneDocument,
  generateId,
  parseHTML,
  renderHTML,
  renderMarkdown,
  parseMarkdown,
} from "./model.js";
import { Toolbar } from "./toolbar.js";
import { Inserter } from "./inserter.js";

export interface OrionWriterOptions {
  content?: string;
  onChange?: (html: string) => void;
  onSave?: (html: string) => void;
  autoSaveInterval?: number;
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
  private markdownPanel: HTMLTextAreaElement;
  private viewMode: "wysiwyg" | "markdown" = "wysiwyg";
  private changeTimer: ReturnType<typeof setTimeout> | null = null;
  private savepoints: Document[] = [];
  private dirty = false;
  private autoSaveTimer: ReturnType<typeof setInterval> | null = null;
  private draggedBlockId: string | null = null;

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
      onFont: (font) => this.execFont(font),
      onInsertTable: () => this.insertTableAtCursor(),
      onToggleMarkdown: () => this.toggleMarkdownView(),
      onUndo: () => this.undo(),
    });

    // Editor container
    this.container = document.createElement("div");
    this.container.className = "ow-editor";
    this.root.appendChild(this.container);

    // Markdown panel (hidden by default)
    this.markdownPanel = document.createElement("textarea");
    this.markdownPanel.className = "ow-markdown-panel";
    this.markdownPanel.style.display = "none";
    this.markdownPanel.spellcheck = false;
    this.markdownPanel.addEventListener("input", () => {
      if (this.viewMode === "markdown") this.emitChange();
    });
    this.root.appendChild(this.markdownPanel);

    // Block inserter
    this.inserter = new Inserter(this.container, {
      onInsert: (type, afterId) => this.insertBlock(type, afterId),
    });

    // Keyboard shortcuts
    this.container.addEventListener("keydown", (e) => this.handleKeydown(e));

    // Paste handling for tables
    this.container.addEventListener("paste", (e) => this.handlePaste(e));

    // Drag-and-drop block reordering
    this.container.addEventListener("dragover", (e) => this.handleDragOver(e));
    this.container.addEventListener("drop", (e) => this.handleDrop(e));

    // Track selection changes for toolbar state
    document.addEventListener("selectionchange", () => this.onSelectionChange());

    // Render initial state
    this.render();

    // Initialize save state and auto-save
    this.savepoints = [cloneDocument(this.doc)];
    this.startAutoSave();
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

  getMarkdown(): string {
    this.syncAllBlocks();
    return renderMarkdown(this.doc);
  }

  setMarkdown(md: string): void {
    this.doc = parseMarkdown(md || "");
    this.render();
  }

  save(): void {
    if (this.viewMode === "markdown") {
      this.doc = parseMarkdown(this.markdownPanel.value);
    } else {
      this.syncAllBlocks();
    }
    this.savepoints.push(cloneDocument(this.doc));
    this.dirty = false;
    if (this.options.onSave) {
      this.options.onSave(renderHTML(this.doc));
    }
  }

  undo(): void {
    if (this.savepoints.length <= 1 && !this.dirty) return;
    if (this.savepoints.length > 1 && !this.dirty) {
      this.savepoints.pop();
    }
    this.doc = cloneDocument(this.savepoints[this.savepoints.length - 1]);
    if (this.viewMode === "markdown") {
      this.markdownPanel.value = renderMarkdown(this.doc);
    } else {
      this.render();
    }
    this.emitChange();
    this.dirty = false;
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

    // Drag handle for block reordering
    const handle = document.createElement("div");
    handle.className = "ow-drag-handle";
    handle.textContent = "\u283F";
    handle.title = "Drag to reorder";
    handle.addEventListener("mousedown", () => { wrapper.draggable = true; });
    wrapper.addEventListener("dragstart", (e) => {
      this.draggedBlockId = block.id;
      wrapper.classList.add("ow-dragging");
      e.dataTransfer!.effectAllowed = "move";
      e.dataTransfer!.setData("text/plain", block.id);
    });
    wrapper.addEventListener("dragend", () => {
      wrapper.draggable = false;
      this.draggedBlockId = null;
      wrapper.classList.remove("ow-dragging");
      this.container.querySelectorAll(".ow-drop-above, .ow-drop-below").forEach(el => {
        el.classList.remove("ow-drop-above", "ow-drop-below");
      });
    });
    wrapper.appendChild(handle);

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

    // Track focused cell position and shade scope
    let activeRow = 0;
    let activeCol = 0;
    let shadeScope: "cell" | "row" | "col" = "cell";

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
      th.addEventListener("focus", () => { activeRow = -1; activeCol = c; });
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
        const bg = data.cellStyles?.[`${r},${c}`];
        if (bg) td.style.backgroundColor = bg;
        td.addEventListener("input", () => {
          const tableData = this.getBlockData(block.id) as TableData;
          if (!tableData.rows[r]) tableData.rows[r] = [];
          tableData.rows[r][c] = td.innerHTML;
          this.emitChange();
        });
        td.addEventListener("focus", () => { activeRow = r; activeCol = c; });
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    wrap.appendChild(table);

    // ─── Controls row 1: structure + clipboard ───────────────────
    const controls = document.createElement("div");
    controls.className = "ow-table-controls";

    // Row buttons
    const addRow = document.createElement("button");
    addRow.type = "button";
    addRow.className = "ow-table-btn";
    addRow.textContent = "+ Row";
    addRow.addEventListener("click", () => {
      const td = this.getBlockData(block.id) as TableData;
      td.rows.push(new Array(td.headers.length).fill(""));
      this.render();
      this.emitChange();
    });
    controls.appendChild(addRow);

    const delRow = document.createElement("button");
    delRow.type = "button";
    delRow.className = "ow-table-btn";
    delRow.textContent = "\u2212 Row";
    delRow.title = "Delete focused row";
    delRow.addEventListener("click", () => {
      const td = this.getBlockData(block.id) as TableData;
      if (activeRow < 0 || td.rows.length <= 1) return;
      td.rows.splice(activeRow, 1);
      if (td.cellStyles) {
        const updated: Record<string, string> = {};
        for (const [key, val] of Object.entries(td.cellStyles)) {
          const [r, c] = key.split(",").map(Number);
          if (r === activeRow) continue;
          updated[`${r > activeRow ? r - 1 : r},${c}`] = val;
        }
        td.cellStyles = Object.keys(updated).length > 0 ? updated : undefined;
      }
      if (activeRow >= td.rows.length) activeRow = td.rows.length - 1;
      this.render();
      this.emitChange();
    });
    controls.appendChild(delRow);

    // Column buttons
    const addCol = document.createElement("button");
    addCol.type = "button";
    addCol.className = "ow-table-btn";
    addCol.textContent = "+ Col";
    addCol.addEventListener("click", () => {
      const td = this.getBlockData(block.id) as TableData;
      td.headers.push(`Column ${td.headers.length + 1}`);
      for (const row of td.rows) row.push("");
      this.render();
      this.emitChange();
    });
    controls.appendChild(addCol);

    const delCol = document.createElement("button");
    delCol.type = "button";
    delCol.className = "ow-table-btn";
    delCol.textContent = "\u2212 Col";
    delCol.title = "Delete focused column";
    delCol.addEventListener("click", () => {
      const td = this.getBlockData(block.id) as TableData;
      if (td.headers.length <= 1) return;
      const col = activeCol >= td.headers.length ? td.headers.length - 1 : activeCol;
      td.headers.splice(col, 1);
      for (const row of td.rows) row.splice(col, 1);
      if (td.cellStyles) {
        const updated: Record<string, string> = {};
        for (const [key, val] of Object.entries(td.cellStyles)) {
          const [r, c] = key.split(",").map(Number);
          if (c === col) continue;
          updated[`${r},${c > col ? c - 1 : c}`] = val;
        }
        td.cellStyles = Object.keys(updated).length > 0 ? updated : undefined;
      }
      if (activeCol >= td.headers.length) activeCol = td.headers.length - 1;
      this.render();
      this.emitChange();
    });
    controls.appendChild(delCol);

    // Separator
    const sep1 = document.createElement("span");
    sep1.className = "ow-tb-sep";
    controls.appendChild(sep1);

    // Copy button
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "ow-table-btn";
    copyBtn.textContent = "Copy";
    copyBtn.title = "Copy table to clipboard";
    copyBtn.addEventListener("click", () => {
      this.copyTableToClipboard(block.id);
    });
    controls.appendChild(copyBtn);

    // Cut button
    const cutBtn = document.createElement("button");
    cutBtn.type = "button";
    cutBtn.className = "ow-table-btn";
    cutBtn.textContent = "Cut";
    cutBtn.title = "Cut table to clipboard";
    cutBtn.addEventListener("click", () => {
      this.cutTable(block.id);
    });
    controls.appendChild(cutBtn);

    // Delete table button
    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "ow-table-btn ow-table-btn-danger";
    deleteBtn.textContent = "Delete";
    deleteBtn.title = "Delete this table";
    deleteBtn.addEventListener("click", () => {
      this.deleteBlock(block.id);
    });
    controls.appendChild(deleteBtn);

    wrap.appendChild(controls);

    // ─── Controls row 2: shade scope + color picker ─────────────
    const shadeRow = document.createElement("div");
    shadeRow.className = "ow-table-controls";

    // Shade scope toggle
    const scopeLabel = document.createElement("span");
    scopeLabel.className = "ow-shade-label";
    scopeLabel.textContent = "Apply to:";
    shadeRow.appendChild(scopeLabel);

    const scopeWrap = document.createElement("div");
    scopeWrap.className = "ow-scope-toggle";
    for (const scope of ["cell", "row", "col"] as const) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `ow-scope-btn${shadeScope === scope ? " ow-scope-active" : ""}`;
      btn.textContent = scope.charAt(0).toUpperCase() + scope.slice(1);
      btn.addEventListener("click", () => {
        shadeScope = scope;
        scopeWrap.querySelectorAll(".ow-scope-btn").forEach(b =>
          b.classList.remove("ow-scope-active")
        );
        btn.classList.add("ow-scope-active");
      });
      scopeWrap.appendChild(btn);
    }
    shadeRow.appendChild(scopeWrap);

    const shadeSep = document.createElement("span");
    shadeSep.className = "ow-tb-sep";
    shadeRow.appendChild(shadeSep);

    const shadeLabel = document.createElement("span");
    shadeLabel.className = "ow-shade-label";
    shadeLabel.textContent = "Shade:";
    shadeRow.appendChild(shadeLabel);

    for (const sc of [
      { color: "transparent", label: "None" },
      { color: "#f0f0f0", label: "Gray" },
      { color: "#e3f2fd", label: "Blue" },
      { color: "#e8f5e9", label: "Green" },
      { color: "#fff9c4", label: "Yellow" },
      { color: "#ffebee", label: "Red" },
    ]) {
      const swatch = document.createElement("button");
      swatch.type = "button";
      swatch.className = "ow-shade-btn";
      swatch.title = sc.label;
      swatch.style.backgroundColor = sc.color === "transparent" ? "#fff" : sc.color;
      if (sc.color === "transparent") swatch.classList.add("ow-shade-none");
      swatch.addEventListener("click", () => {
        if (activeRow < 0) return;
        const td = this.getBlockData(block.id) as TableData;
        if (!td.cellStyles) td.cellStyles = {};

        const applyShade = (r: number, c: number) => {
          if (sc.color === "transparent") {
            delete td.cellStyles![`${r},${c}`];
          } else {
            td.cellStyles![`${r},${c}`] = sc.color;
          }
        };

        if (shadeScope === "cell") {
          applyShade(activeRow, activeCol);
        } else if (shadeScope === "row") {
          for (let c = 0; c < td.headers.length; c++) {
            applyShade(activeRow, c);
          }
        } else {
          for (let r = 0; r < td.rows.length; r++) {
            applyShade(r, activeCol);
          }
        }

        if (Object.keys(td.cellStyles).length === 0) td.cellStyles = undefined;
        this.render();
        this.emitChange();
      });
      shadeRow.appendChild(swatch);
    }

    wrap.appendChild(shadeRow);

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

    // Tab in table — navigate cells
    if (e.key === "Tab" && block.type === "table") {
      e.preventDefault();
      this.handleTableTab(block.id, e.shiftKey);
      return;
    }

    // Enter — split block (or exit empty list item)
    if (e.key === "Enter" && !e.shiftKey && TEXT_BLOCK_TYPES.has(block.type)) {
      e.preventDefault();
      // Enter on empty list item → convert to paragraph (exit list)
      if ((block.type === "ol-item" || block.type === "ul-item") && !this.getBlockContent(block.id).trim()) {
        block.type = "paragraph";
        block.content = "";
        this.render();
        this.emitChange();
        requestAnimationFrame(() => this.focusBlock(block.id, "start"));
        return;
      }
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

    // Keyboard shortcuts for formatting and block conversion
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
      // Ctrl+1–4 for heading conversion, Ctrl+0 for paragraph
      const headingMap: Record<string, BlockType> = {
        "1": "h1", "2": "h2", "3": "h3", "4": "h4", "0": "paragraph",
      };
      if (headingMap[e.key]) {
        e.preventDefault();
        this.convertCurrentBlock(headingMap[e.key]);
        return;
      }
    }
  }

  private handleTableTab(blockId: string, shiftKey: boolean): void {
    const wrapper = this.container.querySelector(`[data-block-id="${blockId}"]`);
    if (!wrapper) return;

    const cells = Array.from(wrapper.querySelectorAll("th[contenteditable], td[contenteditable]")) as HTMLElement[];
    if (cells.length === 0) return;

    const active = document.activeElement as HTMLElement;
    const currentIdx = cells.indexOf(active);

    if (shiftKey) {
      // Shift+Tab — move to previous cell
      if (currentIdx > 0) {
        cells[currentIdx - 1].focus();
      }
    } else {
      // Tab — move to next cell, or add row if in last cell
      if (currentIdx < cells.length - 1) {
        cells[currentIdx + 1].focus();
      } else {
        // Last cell: add a new row
        const data = this.getBlockData(blockId) as TableData;
        if (data) {
          data.rows.push(new Array(data.headers.length).fill(""));
          this.render();
          this.emitChange();
          // Focus the first cell in the new row
          requestAnimationFrame(() => {
            const newWrapper = this.container.querySelector(`[data-block-id="${blockId}"]`);
            if (!newWrapper) return;
            const newCells = newWrapper.querySelectorAll("td[contenteditable]");
            const lastRowStart = newCells[newCells.length - data.headers.length];
            if (lastRowStart) (lastRowStart as HTMLElement).focus();
          });
        }
      }
    }
  }

  private getBlockContent(blockId: string): string {
    const el = this.getEditable(blockId);
    return el ? el.innerHTML : "";
  }

  // ─── Formatting ──────────────────────────────────────────────────

  private execFormat(command: string): void {
    document.execCommand(command, false);
    this.toolbar.updateFormatState();
    this.emitChange();
  }

  private execFont(fontFamily: string): void {
    document.execCommand("fontName", false, fontFamily);
    this.emitChange();
  }

  private insertTableAtCursor(): void {
    const block = this.getActiveBlock();
    const afterId = block?.id ?? this.doc.blocks[this.doc.blocks.length - 1]?.id ?? null;
    this.insertBlock("table", afterId);
  }

  private toggleMarkdownView(): void {
    if (this.viewMode === "wysiwyg") {
      this.syncAllBlocks();
      this.markdownPanel.value = renderMarkdown(this.doc);
      this.container.style.display = "none";
      this.markdownPanel.style.display = "block";
      this.viewMode = "markdown";
      this.toolbar.setMarkdownMode(true);
    } else {
      this.doc = parseMarkdown(this.markdownPanel.value);
      this.markdownPanel.style.display = "none";
      this.container.style.display = "block";
      this.viewMode = "wysiwyg";
      this.toolbar.setMarkdownMode(false);
      this.render();
      this.emitChange();
    }
  }

  private async copyTableToClipboard(blockId: string): Promise<void> {
    const block = this.doc.blocks.find(b => b.id === blockId);
    if (!block?.data || block.type !== "table") return;
    const html = renderHTML({ blocks: [block] });
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([html], { type: "text/plain" }),
        }),
      ]);
    } catch {
      // Fallback for non-secure contexts
      const temp = document.createElement("div");
      temp.innerHTML = html;
      temp.style.position = "fixed";
      temp.style.left = "-9999px";
      document.body.appendChild(temp);
      const range = document.createRange();
      range.selectNodeContents(temp);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      document.execCommand("copy");
      sel?.removeAllRanges();
      temp.remove();
    }
  }

  private async cutTable(blockId: string): Promise<void> {
    await this.copyTableToClipboard(blockId);
    this.deleteBlock(blockId);
  }

  private handlePaste(e: ClipboardEvent): void {
    // Don't intercept paste inside table cells
    const active = document.activeElement;
    if (active && (active.tagName === "TD" || active.tagName === "TH")) return;

    const html = e.clipboardData?.getData("text/html");
    if (!html || !html.includes("<table")) return;

    const parsed = parseHTML(html);
    const hasTable = parsed.blocks.some(b => b.type === "table");
    if (!hasTable) return;

    e.preventDefault();
    const block = this.getActiveBlock();
    const afterId = block?.id ?? this.doc.blocks[this.doc.blocks.length - 1]?.id ?? null;
    let insertIdx = afterId === null
      ? 0
      : this.doc.blocks.findIndex(b => b.id === afterId) + 1;

    for (const b of parsed.blocks) {
      if (b.type === "paragraph" && !b.content.trim()) continue;
      this.doc.blocks.splice(insertIdx++, 0, b);
    }
    this.render();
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

  // ─── Drag and drop ─────────────────────────────────────────────

  private handleDragOver(e: DragEvent): void {
    if (!this.draggedBlockId) return;
    e.preventDefault();
    e.dataTransfer!.dropEffect = "move";

    this.container.querySelectorAll(".ow-drop-above, .ow-drop-below").forEach(el => {
      el.classList.remove("ow-drop-above", "ow-drop-below");
    });

    const target = this.findBlockWrapper(e.target as HTMLElement);
    if (!target || target.dataset.blockId === this.draggedBlockId) return;

    const rect = target.getBoundingClientRect();
    const mid = rect.top + rect.height / 2;
    target.classList.add(e.clientY < mid ? "ow-drop-above" : "ow-drop-below");
  }

  private handleDrop(e: DragEvent): void {
    e.preventDefault();
    if (!this.draggedBlockId) return;

    this.container.querySelectorAll(".ow-drop-above, .ow-drop-below").forEach(el => {
      el.classList.remove("ow-drop-above", "ow-drop-below");
    });

    const target = this.findBlockWrapper(e.target as HTMLElement);
    if (!target) return;

    const targetId = target.dataset.blockId!;
    if (targetId === this.draggedBlockId) return;

    const fromIdx = this.doc.blocks.findIndex(b => b.id === this.draggedBlockId);
    if (fromIdx < 0) return;

    const [moved] = this.doc.blocks.splice(fromIdx, 1);
    let toIdx = this.doc.blocks.findIndex(b => b.id === targetId);
    if (toIdx < 0) toIdx = this.doc.blocks.length;

    const rect = target.getBoundingClientRect();
    if (e.clientY > rect.top + rect.height / 2) toIdx++;

    this.doc.blocks.splice(toIdx, 0, moved);
    this.draggedBlockId = null;
    this.render();
    this.emitChange();
  }

  private findBlockWrapper(el: HTMLElement | null): HTMLElement | null {
    while (el && el !== this.container) {
      if (el.classList.contains("ow-block")) return el;
      el = el.parentElement;
    }
    return null;
  }

  private startAutoSave(): void {
    const interval = this.options.autoSaveInterval ?? 30000;
    if (interval <= 0) return;
    this.autoSaveTimer = setInterval(() => {
      if (this.dirty) this.save();
    }, interval);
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
    this.dirty = true;
    if (!this.options.onChange) return;
    if (this.changeTimer) clearTimeout(this.changeTimer);
    this.changeTimer = setTimeout(() => {
      if (this.viewMode === "markdown") {
        const parsed = parseMarkdown(this.markdownPanel.value);
        this.options.onChange!(renderHTML(parsed));
      } else {
        this.syncAllBlocks();
        this.options.onChange!(renderHTML(this.doc));
      }
    }, 300);
  }
}
