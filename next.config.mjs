/** @type {import('next').NextConfig} */
const nextConfig = {
  // The play videos buffer in a hidden element before they're opened. Browsers
  // only share those bytes with the visible one if the response can be cached.
  async headers() {
    return [
      {
        source: '/play/:file(.+\\.mp4)',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=86400' }],
      },
    ];
  },
  webpack(config) {
    const fileLoaderRule = config.module.rules.find((rule) =>
      rule.test?.test?.('.svg'),
    );

    if (fileLoaderRule) {
      config.module.rules.push(
        {
          ...fileLoaderRule,
          test: /\\.svg$/i,
          resourceQuery: /url/,
        },
        {
          test: /\\.svg$/i,
          issuer: fileLoaderRule.issuer,
          resourceQuery: {
            not: [...(fileLoaderRule.resourceQuery?.not || []), /url/],
          },
          use: ['@svgr/webpack'],
        },
      );

      fileLoaderRule.exclude = /\\.svg$/i;
    }

    return config;
  },
};

export default nextConfig;