/** @type {import('next').NextConfig} */

// The private training app's API lives on the Railway backend. Proxying it through the
// site keeps its session cookie first-party (required for Safari / iPhone home-screen apps).
const trainingApi = (process.env.CRM_API_URL ?? process.env.NEXT_PUBLIC_CRM_API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');

const nextConfig = {
  experimental: {
    // Never reuse a cached copy of a dynamic page on client navigation (Next 14 defaults to
    // 30s). Training pages show live state — e.g. a stale dashboard after leaving a workout
    // via the tab bar would hide "Resume" and offer "Start" instead.
    staleTimes: { dynamic: 0 },
  },
  // Consulting has its own site now. Temporary, so browsers don't hold on to it if a page here comes back.
  async redirects() {
    return ['/routes/consulting', '/routes/consulting/calculator'].map((source) => ({
      source, destination: 'https://www.lynde-engineering.com/', permanent: false,
    }));
  },
  async rewrites() {
    return [
      { source: '/api/training/:path*', destination: `${trainingApi}/training/:path*` },
      // Newsletter signups go to the same backend; same-origin so the form needs no CORS.
      { source: '/api/newsletter/:path*', destination: `${trainingApi}/newsletter/:path*` },
    ];
  },
};

export default nextConfig;
