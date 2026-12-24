import * as esbuild from "esbuild";

const watch = process.argv.includes("--watch");

const ctx = await esbuild.context({
  entryPoints: ["src/main.tsx"],
  bundle: true,
  outdir: "public/dist",
  format: "esm",
  splitting: true,
  jsx: "automatic",
  sourcemap: true,
  minify: !watch,
  define: {
    "process.env.NODE_ENV": watch ? '"development"' : '"production"',
    // The worker serves the SPA, so the API is same-origin by default.
    "import.meta.env.API_BASE": JSON.stringify(process.env.API_BASE ?? ""),
    "import.meta.env.LWL_KEY": JSON.stringify(process.env.LWL_KEY ?? ""),
    "import.meta.env.VAPID_PUBLIC_KEY": JSON.stringify(process.env.VAPID_PUBLIC_KEY ?? ""),
  },
  loader: { ".tsx": "tsx", ".ts": "ts" },
});

if (watch) {
  await ctx.watch();
  console.log("Watching for changes…");
} else {
  await ctx.rebuild();
  await ctx.dispose();
}
