import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {};

export default nextConfig;

// Gives `next dev` the same bindings as production (local D1 via wrangler's
// platform proxy, state in .wrangler/), so getCloudflareContext() works in dev.
initOpenNextCloudflareForDev();
