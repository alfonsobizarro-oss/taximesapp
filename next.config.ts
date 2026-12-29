import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // El HTML de navegación nunca debe cachearse: una copia vieja apunta a
  // chunks con hash de un despliegue anterior y la app no carga. Los chunks
  // /_next/static/* ya van inmutables por su hash.
  async headers() {
    return [
      {
        source: "/",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
      {
        source: "/manifest.webmanifest",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
    ];
  },
};

export default nextConfig;
