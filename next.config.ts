import type { NextConfig } from "next";

const config: NextConfig = {
  // Both switches stop `next dev` writing AGENTS.md into the project.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Native binaries: load them from node_modules instead of bundling.
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node"],
};

export default config;
