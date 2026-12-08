/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Data files read at run time (lib/datafile.ts) must ship with the server functions.
  outputFileTracingIncludes: { '/**': ['./engine/out/*.json'] },
  // Keep the build small enough for the 1 GB Linode: one worker, lower webpack memory.
  experimental: { cpus: 1, workerThreads: false, webpackMemoryOptimizations: true },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ];
  },
};
export default nextConfig;
