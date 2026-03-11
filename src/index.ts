/**
 * OrionWriter — A lightweight, zero-dependency block editor for the web.
 */

export { OrionWriter } from "./editor.js";
export type { OrionWriterOptions } from "./editor.js";
export type { Block, BlockType, Document, TableData, ImageData } from "./model.js";
export { parseHTML, renderHTML, parseMarkdown, renderMarkdown } from "./model.js";

// Import styles — esbuild bundles this into the CSS output
import "./styles.css";
