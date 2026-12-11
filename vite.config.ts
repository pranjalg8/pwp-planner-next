// Vite config. The core-services APIs send CORS headers for any origin (auth is a
// bearer token, not a cookie), so the app calls them directly; no dev proxy needed.
// VITE_BASE sets the path prefix when the app is served under one (e.g. /pwp-planner-next/).
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: process.env.VITE_BASE ?? "/",
  plugins: [react()],
  // amazon-cognito-identity-js (via its buffer dependency) expects a Node-style `global`.
  define: { global: "globalThis" },
});
