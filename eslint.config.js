import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

/**
 * Código da v1 que ainda roda no branch v2 até ser substituído (Fase 5).
 * As regras novas do React Compiler (refs, set-state-in-effect, purity...)
 * apontam problemas reais nele, mas reescrever a v1 só pra agradar o lint é
 * desperdício: esses arquivos morrem. Então, só neles, essas regras viram
 * aviso. Código novo (src/core e o que vier) segue o recomendado completo.
 * Ao apagar um arquivo da v1, tire o glob dele daqui.
 */
const LEGACY_V1 = [
  "src/App.tsx",
  "src/components/**",
  "src/hooks/**",
  "src/contexts/**",
];

const reactCompilerRules = Object.keys(
  reactHooks.configs.flat["recommended-latest"].rules,
).filter(
  (rule) =>
    rule !== "react-hooks/rules-of-hooks" &&
    rule !== "react-hooks/exhaustive-deps",
);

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
    files: LEGACY_V1,
    rules: Object.fromEntries(reactCompilerRules.map((rule) => [rule, "warn"])),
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
          paths: ["react", "react-dom", "tone", "vexflow"].map((name) => ({
            name,
            message: "src/core não pode depender de UI, áudio ou renderização.",
          })),
        },
      ],
    },
  },
);
