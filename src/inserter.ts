/**
 * OrionWriter — Block inserter.
 * Shows a "+" button between blocks that opens a menu to insert new block types.
 */

import type { Block, BlockType } from "./model.js";

export interface InserterOptions {
  onInsert: (type: BlockType, afterId: string | null) => void;
}

const INSERT_MENU_ITEMS: { label: string; type: BlockType; icon: string }[] = [
  { label: "Paragraph", type: "paragraph", icon: "¶" },
  { label: "Heading 1", type: "h1", icon: "H1" },
  { label: "Heading 2", type: "h2", icon: "H2" },
  { label: "Heading 3", type: "h3", icon: "H3" },
  { label: "Ordered List", type: "ol-item", icon: "1." },
  { label: "Bulleted List", type: "ul-item", icon: "•" },
  { label: "Table", type: "table", icon: "⊞" },
  { label: "Image", type: "image", icon: "🖼" },
];

export class Inserter {
  private container: HTMLElement;
  private options: InserterOptions;
  private buttons: HTMLDivElement[] = [];
  private activeMenu: HTMLDivElement | null = null;

  constructor(container: HTMLElement, options: InserterOptions) {
    this.container = container;
    this.options = options;

    // Close menu on outside click
    document.addEventListener("mousedown", (e) => {
      if (this.activeMenu && !this.activeMenu.contains(e.target as Node)) {
        this.closeMenu();
      }
    });
  }

  update(blocks: Block[]): void {
    // Remove old inserter buttons
    for (const btn of this.buttons) {
      btn.remove();
    }
    this.buttons = [];

    // Add inserter between each pair of blocks and after the last
    const blockEls = this.container.querySelectorAll(".ow-block");
    for (let i = 0; i <= blockEls.length; i++) {
      const afterId = i === 0 ? null : blocks[i - 1]?.id || null;
      const btn = this.createButton(afterId);
      if (i < blockEls.length) {
        blockEls[i].before(btn);
      } else if (blockEls.length > 0) {
        this.container.appendChild(btn);
      }
      this.buttons.push(btn);
    }
  }

  private createButton(afterId: string | null): HTMLDivElement {
    const wrap = document.createElement("div");
    wrap.className = "ow-inserter";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ow-inserter-btn";
    btn.textContent = "+";
    btn.title = "Insert block";
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.toggleMenu(wrap, afterId);
    });
    wrap.appendChild(btn);

    return wrap;
  }

  private toggleMenu(wrap: HTMLDivElement, afterId: string | null): void {
    if (this.activeMenu && this.activeMenu.parentElement === wrap) {
      this.closeMenu();
      return;
    }
    this.closeMenu();

    const menu = document.createElement("div");
    menu.className = "ow-inserter-menu";

    for (const item of INSERT_MENU_ITEMS) {
      const menuBtn = document.createElement("button");
      menuBtn.type = "button";
      menuBtn.className = "ow-inserter-menu-item";
      menuBtn.innerHTML = `<span class="ow-inserter-icon">${item.icon}</span>${item.label}`;
      menuBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.closeMenu();
        this.options.onInsert(item.type, afterId);
      });
      menu.appendChild(menuBtn);
    }

    wrap.appendChild(menu);
    this.activeMenu = menu;
  }

  private closeMenu(): void {
    if (this.activeMenu) {
      this.activeMenu.remove();
      this.activeMenu = null;
    }
  }
}
