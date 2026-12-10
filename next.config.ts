import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  ...(process.env.STATIC_EXPORT === "1" ? {
    output: "export", trailingSlash: true, basePath: process.env.NEXT_PUBLIC_BASE_PATH || "",
    ...(process.env.STATIC_OUTPUT_DIR ? { distDir: process.env.STATIC_OUTPUT_DIR } : {}),
  } : {}),
};
export default config;
