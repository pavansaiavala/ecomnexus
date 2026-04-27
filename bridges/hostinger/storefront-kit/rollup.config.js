import resolve from "@rollup/plugin-node-resolve";
import typescript from "@rollup/plugin-typescript";
import replace from "@rollup/plugin-replace";
import terser from "@rollup/plugin-terser";

const buildVersion = process.env.BUILD_VERSION || "0.1.0-dev";

export default {
  input: "src/index.ts",
  output: {
    file: "dist/nexus-hostinger.min.js",
    format: "iife",
    name: "NexusHostinger",
  },
  plugins: [
    resolve(),
    typescript({ tsconfig: "./tsconfig.json" }),
    replace({
      preventAssignment: true,
      "__BUILD_VERSION__": buildVersion,
    }),
    terser(),
  ],
};
