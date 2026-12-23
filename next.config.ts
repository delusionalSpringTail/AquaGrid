import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: false,
  productionBrowserSourceMaps: false,
  images: { unoptimized: true },
};

export default nextConfig;
