import path from "node:path";
import { env, pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";

// Runs on the CPU. The model is downloaded once into .models/.
env.cacheDir = path.join(process.cwd(), ".models");

export const EMBED_MODEL = "Xenova/bge-small-en-v1.5";
// BGE models expect this prefix on queries, not on passages.
export const QUERY_PREFIX = "Represent this sentence for searching relevant passages: ";

let extractor: Promise<FeatureExtractionPipeline> | undefined;

export async function embed(texts: string[]): Promise<number[][]> {
  extractor ??= pipeline("feature-extraction", EMBED_MODEL, { dtype: "q8" });
  const model = await extractor;
  const output = await model(texts, { pooling: "cls", normalize: true });
  return output.tolist() as number[][];
}
