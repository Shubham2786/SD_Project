import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: [
    '@smart-ambulance/types',
    '@smart-ambulance/contracts',
    '@smart-ambulance/validation',
  ],
};

export default nextConfig;

