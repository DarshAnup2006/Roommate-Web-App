/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    outputFileTracingIncludes: {
      "/api/**/*": [
        "./node_modules/.prisma/client/**/*",
        "./node_modules/@prisma/client/**/*",
        "./node_modules/@prisma/adapter-pg/**/*",
        "./node_modules/pg/**/*",
      ],
    },
  },
};

export default nextConfig;
