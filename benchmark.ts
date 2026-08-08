import dotenv from "dotenv";
import { pool } from "./db";
import pgvector from "pgvector/pg";
import { getEmbedding } from "./services";

dotenv.config();

async function benchmarkHybridSearch(userQuery: string) {
  console.log(`\n==================================================`);
  console.log(`📊 Benchmarking Query: "${userQuery}"`);
  console.log(`==================================================\n`);

  const client = await pool.connect();

  try {
    await pgvector.registerTypes(client);

    // 1. Generate query embedding & measure latency
    const startEmbedding = performance.now();
    const queryEmbedding = await getEmbedding(userQuery);
    const embeddingTime = (performance.now() - startEmbedding).toFixed(2);
    console.log(`⏱️ Embedding Generation Latency: ${embeddingTime} ms`);

    // 2. Run EXPLAIN ANALYZE on Hybrid Query
    const explainQuery = `
      EXPLAIN ANALYZE
      WITH vector_matches AS (
        SELECT id, content, ROW_NUMBER() OVER (ORDER BY embedding <=> $1) AS rank
        FROM document_chunks
        ORDER BY embedding <=> $1
        LIMIT 5
      ),
      text_matches AS (
        SELECT id, content, ROW_NUMBER() OVER (ORDER BY ts_rank(to_tsvector('english', content), plainto_tsquery('english', $2)) DESC) AS rank
        FROM document_chunks
        WHERE to_tsvector('english', content) @@ plainto_tsquery('english', $2)
        LIMIT 5
      )
      SELECT 
        COALESCE(v.id, t.id) AS id,
        COALESCE(v.content, t.content) AS content,
        (COALESCE(1.0 / (60 + v.rank), 0.0) + COALESCE(1.0 / (60 + t.rank), 0.0)) AS combined_score
      FROM vector_matches v
      FULL OUTER JOIN text_matches t ON v.id = t.id
      ORDER BY combined_score DESC
      LIMIT 2;
    `;

    const startQuery = performance.now();
    const result = await client.query(explainQuery, [
      pgvector.toSql(queryEmbedding),
      userQuery,
    ]);
    const totalDbTime = (performance.now() - startQuery).toFixed(2);

    console.log(`\n🔍 PostgreSQL Query Execution Plan & Metrics:`);
    console.log(`--------------------------------------------------`);
    result.rows.forEach((row) => {
      console.log(row["QUERY PLAN"]);
    });
    console.log(`--------------------------------------------------`);
    console.log(`⏱️ Total DB Query Execution Latency: ${totalDbTime} ms\n`);
  } catch (error) {
    console.error("❌ Benchmarking failed:", error);
  } finally {
    client.release();
    await pool.end();
  }
}

benchmarkHybridSearch("database connection pool limit");
