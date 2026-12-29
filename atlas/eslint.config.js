import tseslint from "typescript-eslint";

const uiImports = ["react", "react-dom", "react/*", "react-dom/*", "maplibre-gl", "maplibre-gl/*"];

export default tseslint.config(
  { ignores: ["**/node_modules", "**/dist", "**/.impeccable"] },
  ...tseslint.configs.recommended,
  {
    // The data layer and lookups must work without any UI (SPEC.md section 5).
    files: ["packages/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ group: uiImports, message: "packages/ must not depend on the UI." }] }],
      "no-restricted-globals": ["error", "window", "document", "localStorage", "sessionStorage"],
    },
  },
  {
    // The UI goes through AtlasStore, never straight to the database.
    files: ["apps/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ group: ["dexie", "dexie/*", "@atlas/data/*"], message: "Use AtlasStore from @atlas/data." }] }],
      "no-restricted-globals": ["error", "indexedDB"],
    },
  },
);
