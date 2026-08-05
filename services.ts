import "dotenv/config";
import { GoogleGenAI } from "@google/genai";
import Groq from "groq-sdk";
import pgvector from "pgvector/pg";
import { createClient } from "redis";
import { pool, initDB } from "./db";
import { calculateCosineSimilarity, splitTextIntoChunks } from "./helper";

const geminiKey = process.env.GEMINI_API_KEY;
const groqKey = process.env.GROQ_API_KEY;
const ai = geminiKey ? new GoogleGenAI({ apiKey: geminiKey }) : undefined;
const groq = groqKey ? new Groq({ apiKey: groqKey }) : undefined;
const redisClient = createClient({
  url: process.env.REDIS_URL ?? "redis://localhost:6379",
});
const semanticCache: Array<{ embedding: number[]; answer: string }> = [];
const MAX_SEMANTIC_CACHE_ENTRIES = 100;

redisClient.on("error", (error) => console.error("Redis error:", error));

function requireClients(): { ai: GoogleGenAI; groq: Groq } {
  if (!ai || !groq)
    throw new Error("GEMINI_API_KEY and GROQ_API_KEY must be configured.");
  return { ai, groq };
}

export async function connectRedis(): Promise<void> {
  if (!redisClient.isOpen) await redisClient.connect();
  console.log("Connected to Redis.");
}

export async function closeRedis(): Promise<void> {
  if (redisClient.isOpen) await redisClient.quit();
}

export async function getEmbedding(text: string): Promise<number[]> {
  const { ai: client } = requireClients();
  const result = await client.models.embedContent({
    model: "gemini-embedding-001",
    contents: text,
    config: { outputDimensionality: 768 },
  });
  const embedding = result.embeddings?.[0]?.values;
  if (!embedding) throw new Error("Embedding provider returned no vector.");
  return embedding;
}

export async function ingestDocument(
  documentId: string,
  content: string,
  metadata: Record<string, unknown>,
): Promise<number> {
  const chunks = splitTextIntoChunks(content);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM document_chunks WHERE document_id = $1", [
      documentId,
    ]);
    for (const [chunkIndex, chunk] of chunks.entries()) {
      const embedding = await getEmbedding(chunk);
      await client.query(
        `INSERT INTO document_chunks (document_id, chunk_index, content, metadata, embedding)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          documentId,
          chunkIndex,
          chunk,
          JSON.stringify({ ...metadata, chunkIndex }),
          pgvector.toSql(embedding),
        ],
      );
    }
    await client.query("COMMIT");
    return chunks.length;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function retrieveContext(query: string): Promise<string> {
  const embedding = await getEmbedding(query);
  const { rows } = await pool.query<{ content: string }>(
    `SELECT content FROM document_chunks ORDER BY embedding <=> $1 LIMIT 4`,
    [pgvector.toSql(embedding)],
  );
  return rows.map((row) => row.content).join("\n\n");
}

async function generateRagAnswer(query: string): Promise<string> {
  const cacheKey = `rag:answer:${query.toLowerCase()}`;
  const cached = await redisClient.get(cacheKey);
  if (cached) return cached;

  const context = await retrieveContext(query);
  if (!context) return "I do not have enough information to answer.";

  const { groq: client } = requireClients();
  const completion = await client.chat.completions.create({
    model: process.env.GROQ_MODEL ?? "llama-3.1-8b-instant",
    temperature: 0.2,
    messages: [
      {
        role: "system",
        content:
          "Answer only from the supplied context. If it does not answer the question, say: I do not have enough information to answer.",
      },
      { role: "user", content: `Context:\n${context}\n\nQuestion: ${query}` },
    ],
  });
  const answer =
    completion.choices[0]?.message.content?.trim() ||
    "I do not have enough information to answer.";
  await redisClient.set(cacheKey, answer, { EX: 600 });
  return answer;
}

export async function generateAnswer(query: string): Promise<string> {
  const embedding = await getEmbedding(query);
  const cached = semanticCache.find(
    (entry) => calculateCosineSimilarity(embedding, entry.embedding) >= 0.88,
  );
  if (cached) return cached.answer;

  const answer = await generateRagAnswer(query);
  semanticCache.unshift({ embedding, answer });
  if (semanticCache.length > MAX_SEMANTIC_CACHE_ENTRIES) semanticCache.pop();
  return answer;
}

export { initDB };
