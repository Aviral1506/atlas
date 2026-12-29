import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { travelsFile } from "./travels-file.ts";

export default defineConfig({ plugins: [react(), travelsFile()], build: { chunkSizeWarningLimit: 1500 } });
