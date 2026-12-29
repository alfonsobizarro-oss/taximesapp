import vinext from "vinext";
import { defineConfig } from "vite";

export default defineConfig(async () => {
  process.env.CLOUDFLARE_CF_FETCH_ENABLED ??= "false";
  process.env.WRANGLER_SEND_METRICS ??= "false";
  const { cloudflare } = await import("@cloudflare/vite-plugin");
  return {
    // Safari/iOS antiguos del equipo: nada de sintaxis posterior a Safari 15.
    build: { target: 'safari15' },
    plugins: [vinext(), cloudflare({
      viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
      inspectorPort: false,
      config: {
        name: "taximesapp",
        main: "vinext/server/fetch-handler",
        compatibility_date: "2026-05-15",
        compatibility_flags: ["nodejs_compat"],
      },
    })],
  };
});
