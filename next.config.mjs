/** @type {import('next').NextConfig} */
const nextConfig = {
  compress: true,
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  reactStrictMode: true,
  // Guarantee the OG card's serif TTFs are bundled into the serverless functions
  // that render opengraph-image routes (og.tsx reads them with fs at runtime).
  // (Next 14 reads this key only under `experimental` — at the top level it was
  // silently ignored and every OG card 500'd.)
  experimental: {
    outputFileTracingIncludes: {
      '/**/opengraph-image': ['./src/lib/fonts/**'],
    },
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      { protocol: 'https', hostname: '**.cloudinary.com' },
      { protocol: 'https', hostname: '**.supabase.co' },
    ],
  },
  logging: {
    fetches: { fullUrl: false },
  },
  // Trips merged into Cities (2026-12): the city page is now what's on AND the
  // trip around it. Permanent redirects keep old links and search rankings.
  async redirects() {
    return [
      { source: '/trips', destination: '/cities', permanent: true },
      { source: '/trips/:city', destination: '/cities/:city', permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-DNS-Prefetch-Control', value: 'on' },
        ],
      },
      {
        source: '/_next/static/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      {
        source: '/fonts/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
    ];
  },
};

export default nextConfig;
