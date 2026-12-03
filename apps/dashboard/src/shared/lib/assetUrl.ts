/** Resolve a bundled asset to a browser-loadable URL in Vite or Next.js. */
export function assetUrl(asset: unknown): string {
  if (typeof asset === "string") return asset;
  if (asset && typeof asset === "object" && "src" in asset) {
    const src = (asset as { src?: unknown }).src;
    if (typeof src === "string") return src;
  }
  return "";
}
