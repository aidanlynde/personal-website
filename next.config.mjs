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
  // The journey is the homepage now, so the pages it replaced lead to its stops, and consulting to its own site.
  // Temporary, so browsers don't hold on to them if a page comes back.
  async redirects() {
    const to = (destination, ...sources) => sources.map((source) => ({ source, destination, permanent: false }));
    return [
      ...to('/', '/journey'),
      ...to('/#about', '/routes/about'),
      ...to('/#projects', '/routes/projects', '/routes/projects/:page'),
      ...to('/#travel', '/routes/travel'),
      ...to('/tools', '/routes/tools'),
      ...to('/tools/convert-images', '/routes/tools/heictopng'),
      ...to('https://www.lynde-engineering.com/', '/routes/consulting', '/routes/consulting/calculator'),
    ];
  },
  // The tools promise that nothing leaves the device, so the browser is told to hold them to it: no page with tools on
  // it may send anything to another site. The one exception is the leaked password check (see LeakedPassword.tsx).
  async headers() {
    const only = (also = '') => [{ key: 'Content-Security-Policy', value: `connect-src 'self' blob: data:${also}; img-src 'self' blob: data:; form-action 'self'; object-src 'none'; base-uri 'self'` }];
    const pwned = ' https://api.pwnedpasswords.com';
    return [{ source: '/', headers: only(pwned) }, { source: '/tools/:path*', headers: only() }, { source: '/tools/leaked-password', headers: only(pwned) }];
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
