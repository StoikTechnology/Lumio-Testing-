/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  // Relative asset URLs, so the exported dashboard works from any folder of the Lumio site (it ships as /dashboard/).
  assetPrefix: ".",
  trailingSlash: true,
  images: { disableStaticImages: true, unoptimized: true },
};

export default nextConfig;
