import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  webpack: (config) => {
    // Workaround for Next.js 15 flight-manifest-plugin bug where a ConcatenatedModule
    // assigned webpack deterministic module ID `0` is skipped by `if (concatenatedModId)`.
    config.optimization.concatenateModules = false;
    return config;
  },
};

export default nextConfig;
