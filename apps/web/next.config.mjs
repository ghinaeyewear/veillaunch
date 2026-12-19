/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Guarded optional dependency: packages/zk-client is built concurrently by
  // another agent. The app compiles standalone; zkClient.ts resolves it
  // dynamically at runtime and degrades gracefully if it is missing.
  webpack: (config, { isServer }) => {
    config.resolve.fallback = {
      ...config.resolve.fallback,
      fs: false,
      path: false,
      crypto: false,
    };
    // pino-pretty is optional in @walletconnect/logger and never needed in browser.
    config.resolve.alias = {
      ...config.resolve.alias,
      "pino-pretty": false,
      "@react-native-async-storage/async-storage": false,
    };
    return config;
  },
  typescript: {
    ignoreBuildErrors: false,
  },
};

export default nextConfig;
