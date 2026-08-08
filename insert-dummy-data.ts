import { pool } from "./db";
import pgvector from "pgvector/pg";
import { getEmbedding } from "./services";

// Sample technical documentation chunks
const sampleDocuments = [
  {
    documentId: "doc_config_001",
    chunkIndex: 0,
    content:
      "Our database connection pool is configured with a max of 20 connections and a 10s idle timeout.",
    metadata: { category: "database", author: "ops_team" },
  },
  {
    documentId: "doc_node_002",
    chunkIndex: 0,
    content:
      "Node.js uses an event loop with non-blocking I/O to handle thousands of concurrent connections.",
    metadata: { category: "runtime", author: "dev_team" },
  },
  {
    documentId: "doc_vector_003",
    chunkIndex: 0,
    content:
      "To optimize vector database search performance, build an HNSW index on the embedding column.",
    metadata: { category: "search", author: "ai_team" },
  },
  {
    documentId: "doc_fts_004",
    chunkIndex: 0,
    content:
      "PostgreSQL full-text search uses to_tsvector and to_tsquery to match exact keywords efficiently.",
    metadata: { category: "database", author: "db_team" },
  },
];

export async function insertDataToDB() {
  console.log("🚀 Starting database seeding process...\n");
  const client = await pool.connect();
  try {
    // 3. Generate embeddings and insert documents
    console.log("3️⃣ Generating embeddings and inserting documents...");
    for (const doc of sampleDocuments) {
      console.log(
        `   ⏳ Processing [${doc.documentId}]: "${doc.content.substring(0, 45)}..."`,
      );

      const embedding = await getEmbedding(doc.content);

      await client.query(
        `INSERT INTO document_chunks 
          (document_id, chunk_index, content, metadata, embedding) 
         VALUES 
          ($1, $2, $3, $4, $5)`,
        [
          doc.documentId,
          doc.chunkIndex,
          doc.content,
          JSON.stringify(doc.metadata),
          pgvector.toSql(embedding),
        ],
      );
    }
    console.log("\n✅ All document chunks and embeddings stored successfully.");
  } catch (e) {
    console.error("❌ Error while inserting doc:", e);
  }
}
