import { defineConfig } from "oxlint";
import core from "ultracite/oxlint/core";
import react from "ultracite/oxlint/react";
import tanstack from "ultracite/oxlint/tanstack";

export default defineConfig({
  extends: [core, react, tanstack],
  ignorePatterns: [
    ...(core.ignorePatterns ?? []),
    "drizzle/**/*",
    "src/components/ui/**/*",
  ],
  options: {
    typeAware: true,
    typeCheck: true,
  },
  rules: {
    "func-style": "off",
    "no-inline-comments": "off",
    // The React Compiler already memoises context values.
    "react/jsx-no-constructed-context-values": "off",
    "sort-keys": "off",
  },
});
