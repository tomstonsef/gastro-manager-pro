import type { NextConfig } from "next";

const standalone = process.env.NEXT_STANDALONE === "1";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  serverExternalPackages: ["@prisma/client", "prisma", "@cantoo/pdf-lib"],
  ...(standalone
    ? {
        output: "standalone" as const,
        outputFileTracingIncludes: {
          "/*": ["./prisma/**/*", "./node_modules/.prisma/**/*", "./node_modules/@prisma/engines/**/*"],
        },
      }
    : {}),
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
          { key: "X-DNS-Prefetch-Control", value: "off" },
        ],
      },
      {
        source: "/manifest.webmanifest",
        headers: [{ key: "Cache-Control", value: "public, max-age=0, must-revalidate" }],
      },
    ];
  },
};

export default nextConfig;