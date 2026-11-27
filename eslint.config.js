import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist"] },
  {
    extends: [
      js.configs.recommended,
      ...tseslint.configs.recommended,
      reactHooks.configs.flat["recommended-latest"],
    ],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      "react-refresh": reactRefresh,
    },
    rules: {
      "react-refresh/only-export-components": [
        "warn",
        { allowConstantExport: true },
      ],
    },
  },
  {
    // O núcleo é TS puro: sem DOM, sem React, sem áudio, sem renderização.
    // É isso que deixa ele testável em node e reaproveitável em qualquer tela.
    files: ["src/core/**/*.ts"],
    ignores: ["src/core/**/*.test.ts"],
    languageOptions: { globals: {} },
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: ["react", "react-dom", "pixi.js", "vexflow"].map((name) => ({
            name,
            message: "src/core não pode depender de UI, áudio ou renderização.",
          })),
        },
      ],
    },
  },
);
