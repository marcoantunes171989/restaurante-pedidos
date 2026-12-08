// Só para ver a janela "Configurar balança" isolada no navegador (sem banco nem login):
//   npx vite --config e2e/balanca-app/vite.config.mjs
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

export default defineConfig({ root: dirname(fileURLToPath(import.meta.url)), plugins: [react()] });
