import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite", "nodemailer"],
  images: { unoptimized: true },
  experimental: { optimizePackageImports: ["lucide-react"] },
};

export default nextConfig;
