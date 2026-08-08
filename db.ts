import "dotenv/config";
import { Pool } from "pg";
import pgvector from "pgvector/pg";

export const pool = new Pool({
  connectionString:
    process.env.DATABASE_URL ??
    "postgresql://postgres:postgres@localhost:5432/postgres",
});

pool.on("connect", async (client) => {
  // Ensure extension exists before registering types
  await client.query("CREATE EXTENSION IF NOT EXISTS vector;");
  void pgvector.registerTypes(client);
});

export async function initDB(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("CREATE EXTENSION IF NOT EXISTS vector");
    await client.query(`
      CREATE TABLE IF NOT EXISTS document_chunks (
        id BIGSERIAL PRIMARY KEY,
        document_id VARCHAR(255) NOT NULL,
        chunk_index INTEGER NOT NULL DEFAULT 0,
        content TEXT NOT NULL,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        embedding VECTOR(768) NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    // These statements make databases created by the earlier tutorial version compatible.
    await client.query(
      "ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS chunk_index INTEGER NOT NULL DEFAULT 0",
    );
    await client.query(
      "ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()",
    );
    await client.query(
      "ALTER TABLE document_chunks ALTER COLUMN metadata SET DEFAULT '{}'::jsonb",
    );
    await client.query(
      "UPDATE document_chunks SET metadata = '{}'::jsonb WHERE metadata IS NULL",
    );
    await client.query(
      "ALTER TABLE document_chunks ALTER COLUMN metadata SET NOT NULL",
    );
    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS document_chunks_document_chunk_idx
      ON document_chunks (document_id, chunk_index)
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS document_chunks_embedding_idx
      ON document_chunks USING hnsw (embedding vector_cosine_ops)
    `);
    console.log("Postgres schema initialized.");
  } finally {
    client.release();
  }
}
