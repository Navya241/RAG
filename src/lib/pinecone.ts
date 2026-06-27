import dotenv from "dotenv";
import path from "path";
dotenv.config({ path: path.resolve(process.cwd(), ".env"), override: true });
import { Pinecone } from "@pinecone-database/pinecone";

export type ChunkMetadata = {
  text: string;
  sessionId: string;
};

let pineconeClient: Pinecone | null = null;

const getPineconeClient = () => {
  if (pineconeClient) return pineconeClient;

  const apiKey = process.env.PINECONE_API_KEY;
  if (!apiKey) {
    throw new Error("PINECONE_API_KEY is missing from environment variables.");
  }

  pineconeClient = new Pinecone({ apiKey });
  return pineconeClient;
};

const getIndexName = () => {
  const indexName = process.env.PINECONE_INDEX_NAME;
  if (!indexName) {
    throw new Error("PINECONE_INDEX_NAME is missing from environment variables.");
  }
  return indexName;
};

/**
 * Upsert document chunk vectors to a Pinecone index under a namespace.
 */
export async function upsertChunks(
  sessionId: string,
  chunks: string[],
  embeddings: number[][]
): Promise<void> {
  const client = getPineconeClient();
  const indexName = getIndexName();
  const index = client.index<ChunkMetadata>(indexName);

  const records = chunks.map((chunk, idx) => ({
    id: `${sessionId}-chunk-${idx}`,
    values: embeddings[idx],
    metadata: {
      text: chunk,
      sessionId,
    },
  }));

  // Batch upsert in chunks of 100 to avoid Pinecone payload limits
  const batchSize = 100;
  for (let i = 0; i < records.length; i += batchSize) {
    const batch = records.slice(i, i + batchSize);
    await index.namespace(sessionId).upsert({ records: batch });
  }
}

/**
 * Perform a similarity search in Pinecone.
 */
export async function querySimilarity(
  sessionId: string,
  queryVector: number[],
  topK = 3
): Promise<{ text: string; score: number }[]> {
  const client = getPineconeClient();
  const indexName = getIndexName();
  const index = client.index<ChunkMetadata>(indexName);

  const response = await index.namespace(sessionId).query({
    vector: queryVector,
    topK,
    includeMetadata: true,
  });

  return (response.matches ?? [])
    .map((match) => ({
      text: match.metadata?.text ?? "",
      score: match.score ?? 0,
    }))
    .filter((match) => match.text !== "");
}

/**
 * Clean up all vectors in a namespace when resetting or starting over.
 */
export async function clearNamespace(sessionId: string): Promise<void> {
  try {
    const client = getPineconeClient();
    const indexName = getIndexName();
    const index = client.index(indexName);
    await index.namespace(sessionId).deleteAll();
  } catch (error) {
    console.error("Error clearing namespace in Pinecone:", error);
  }
}
