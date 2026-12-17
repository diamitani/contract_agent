/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  // The agent reads these files at run time. Tell Vercel to ship them with every API route.
  outputFileTracingIncludes: {
    "/api/**/*": ["./lib/agent/SOUL.md", "./lib/agent/skills/**/*", "./lib/agent/library-data/**/*"],
  },
  images: {
    unoptimized: true,
  },
}

export default nextConfig
