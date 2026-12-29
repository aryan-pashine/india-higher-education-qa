import type { NextConfig } from "next";

const config: NextConfig = {
  // Both switches stop `next dev` writing AGENTS.md into the project.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Native binaries: load them from node_modules instead of bundling.
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node"],
  // A host copies only the files it can see a function using. These are loaded in ways it cannot see.
  // The runtime is for Linux only, which keeps the other systems' binaries out.
  outputFileTracingIncludes: {
    "/api/ask": [
      "./data/index.json",
      "./.models/**/*",
      "./node_modules/onnxruntime-common/package.json",
      "./node_modules/onnxruntime-common/dist/**/*",
      "./node_modules/onnxruntime-node/package.json",
      "./node_modules/onnxruntime-node/dist/**/*",
      "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/onnxruntime_binding.node",
      "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/libonnxruntime.so.1",
    ],
  },
};

export default config;
