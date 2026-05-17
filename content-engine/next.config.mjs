/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  basePath: "/ce",
  experimental: {
    instrumentationHook: true,
    // Puppeteer + Handlebars + node-cron read from the filesystem and use
    // node-only modules (`fs`, `path`, `node:stream`, etc). Keep them out of
    // the bundler so they resolve at runtime against Node's require.
    serverComponentsExternalPackages: [
      "puppeteer",
      "puppeteer-core",
      "@puppeteer/browsers",
      "handlebars",
      "node-cron",
    ],
  },
  webpack: (config, { isServer }) => {
    if (isServer) {
      // Belt-and-braces: also mark them as webpack externals on the server
      // build so the trace from `instrumentation.ts → lib/cron → orchestrator
      // → handlers → puppeteer` doesn't get pulled through webpack.
      config.externals = config.externals || [];
      const extra = ["puppeteer", "puppeteer-core", "@puppeteer/browsers", "handlebars", "node-cron"];
      if (Array.isArray(config.externals)) {
        config.externals.push(...extra.map((m) => ({ [m]: `commonjs ${m}` })));
      }
    }
    return config;
  },
};

export default nextConfig;
