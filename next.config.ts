import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  typescript: { ignoreBuildErrors: false },
  eslint: { ignoreDuringBuilds: true },
  experimental: {
    // Server Actions cap request bodies at 1 MB by default, which would refuse
    // most real uploads. Match the 50 MB per-file cap, plus room for the form.
    serverActions: { bodySizeLimit: '52mb' },
  },
};

export default nextConfig;
