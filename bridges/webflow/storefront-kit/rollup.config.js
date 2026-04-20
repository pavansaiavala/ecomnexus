import nodeResolve from "@rollup/plugin-node-resolve";
import typescript from "@rollup/plugin-typescript";
import terser from "@rollup/plugin-terser";
import replace from "@rollup/plugin-replace";

/**
 * UMD build. The script is loaded via `<script async>` in Webflow's footer,
 * so we must not assume a module system on the page. UMD + a global name
 * ("NexusWebflow") covers every consumption mode.
 */

export default {
  input: "src/index.ts",
  output: {
    file: "dist/nexus-webflow.min.js",
    format: "umd",
    name: "NexusWebflow",
    sourcemap: true,
  },
  plugins: [
    replace({
      preventAssignment: true,
      values: {
        __BUILD_VERSION__: JSON.stringify(process.env.BUILD_VERSION || "0.1.0"),
      },
    }),
    nodeResolve({ browser: true }),
    typescript({ tsconfig: "./tsconfig.json" }),
    terser({
      compress: { passes: 2, drop_console: false },
      format: { comments: false },
    }),
  ],
};
