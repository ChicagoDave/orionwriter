import * as esbuild from "esbuild";

const watch = process.argv.includes("--watch");

const buildOptions = {
  entryPoints: ["src/index.ts"],
  bundle: true,
  outfile: "dist/orionwriter.js",
  format: "iife",
  globalName: "OrionWriter",
  platform: "browser",
  target: "es2022",
  sourcemap: true,
  minify: !watch,
  footer: {
    // Expose the default export as the global
    js: "if(typeof OrionWriter!=='undefined'&&OrionWriter.OrionWriter){OrionWriter=OrionWriter.OrionWriter;}",
  },
};

if (watch) {
  const ctx = await esbuild.context(buildOptions);
  await ctx.watch();
  console.log("Watching for changes...");
} else {
  await esbuild.build(buildOptions);
  console.log("Build complete.");
}
