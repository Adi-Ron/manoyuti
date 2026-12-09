/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  async redirects() {
    return [
      { source: '/training/dissertation-mentoring', destination: '/research/', permanent: true },
      { source: '/training/research-tools-workshop', destination: '/research/', permanent: true },
      { source: '/training/qualitative-research-masterclass', destination: '/research/', permanent: true },
      { source: '/training', destination: '/#services', permanent: true },
      { source: '/training/:path*', destination: '/contact/', permanent: true }
    ];
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "*.supabase.co" },
      { protocol: "https", hostname: "fonts.googleapis.com" },
      { protocol: "https", hostname: "fonts.gstatic.com" },
    ],
  },
  experimental: {
    optimizePackageImports: ["@supabase/supabase-js"],
  },
};

export default nextConfig;
