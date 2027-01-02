// @lovable.dev/vite-tanstack-config already includes the project's required plugins.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  // GitHub Pages serves project sites from a repository subpath.
  base: "/wifi-deadzone-detection-network-optimization-system/",
  tanstackStart: {
    // Keep the existing server entry and prerender the static home page for GitHub Pages.
    server: { entry: "server" },
    prerender: {
      enabled: true,
      crawlLinks: true,
      failOnError: true,
      autoSubfolderIndex: false,
    },
  },
});
