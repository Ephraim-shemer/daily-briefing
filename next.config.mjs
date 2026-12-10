// Static export for GitHub Pages. The site is served from /<repo>/, so the
// deploy workflow sets NEXT_PUBLIC_BASE_PATH (e.g. "/daily-briefing").
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  basePath,
  trailingSlash: true,
  images: { unoptimized: true },
};

export default nextConfig;
