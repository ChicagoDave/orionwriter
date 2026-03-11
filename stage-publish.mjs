#!/usr/bin/env node
/**
 * Stages OrionWriter for npm publish via TSF.
 *
 * 1. Builds the IIFE bundle + CSS via esbuild (build.mjs)
 * 2. Generates .d.ts declarations via tsc
 * 3. Copies dist/ to ~/.tsf-publish/orionwriter/
 * 4. Writes a clean package.json in staging
 *
 * After staging: `npx tsf publish [--dry-run]`
 */
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync, existsSync } from "fs";
import { join } from "path";
import { execSync } from "child_process";
import { homedir } from "os";

const stagingDir = join(homedir(), ".tsf-publish", "orionwriter");

// Clean previous staging
if (existsSync(stagingDir)) {
  rmSync(stagingDir, { recursive: true });
}
mkdirSync(stagingDir, { recursive: true });

// Build JS bundle + CSS
console.log("Building JS + CSS...");
execSync("node build.mjs", { stdio: "inherit" });

// Generate type declarations
console.log("Generating declarations...");
execSync("npx tsc -p tsconfig.publish.json", { stdio: "inherit" });

// Copy dist/ to staging
cpSync("dist", stagingDir, { recursive: true });

// Generate clean publish manifest
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
delete pkg.devDependencies;
delete pkg.scripts;
delete pkg.files;
pkg.main = "./orionwriter.js";
pkg.types = "./index.d.ts";
pkg.exports = {
  ".": {
    types: "./index.d.ts",
    import: "./orionwriter.js",
    default: "./orionwriter.js",
  },
  "./style.css": "./orionwriter.css",
};

writeFileSync(join(stagingDir, "package.json"), JSON.stringify(pkg, null, 2) + "\n");

console.log(`Staged to ${stagingDir}`);
