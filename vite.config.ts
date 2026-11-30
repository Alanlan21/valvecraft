/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// https://vite.dev/config/
export default defineConfig({
  server: {
    host: true,
  },
  plugins: [react(), tailwindcss()],
  build: {
    // Vite 8 usa Rolldown: o antigo `manualChunks` em formato de objeto não
    // existe mais. `codeSplitting.groups` faz o mesmo papel.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: "vexflow", test: /node_modules[\\/]vexflow/ }],
        },
      },
    },
  },
  test: {
    // O núcleo (src/core) é TS puro: roda em ambiente node, sem DOM.
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
