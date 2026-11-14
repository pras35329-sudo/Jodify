/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Images from Supabase Storage will be enabled in Phase 3.
  images: {
    remotePatterns: [],
  },
};

export default nextConfig;
