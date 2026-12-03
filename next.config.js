/** @type {import('next').NextConfig} */
const nextConfig = {
  compiler: {
    // Strip console.log/info/warn from production builds; keep console.error
    removeConsole: process.env.NODE_ENV === 'production' ? { exclude: ['error'] } : false,
  },
  output: 'standalone',
};

module.exports = nextConfig;
