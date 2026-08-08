import { pool } from "./db";
import { getEmbedding } from "./services";
import pgvector from "pgvector/pg";

async function performHybridSearch(userQuery: string) {
  console.log(`\n🔎 Running Hybrid Search for: "${userQuery}"...`);

  // 1. Get the embedding vector for meaning search
  const queryEmbedding = await getEmbedding(userQuery);

  const client = await pool.connect();

  try {
    // 2. Run our Hybrid SQL Query
    const queryText = `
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
      LIMIT 3;
    `;

    const result = await client.query(queryText, [
      pgvector.toSql(queryEmbedding), // $1 = Embedding array
      userQuery, // $2 = User plain text search
    ]);

    console.log(`\n✅ Top Hybrid Results:`);
    result.rows.forEach((row, index) => {
      const score = parseFloat(row.combined_score);
      console.log(`\n[Result #${index + 1}] (Score: ${score.toFixed(4)})`);
      console.log(`Content: "${row.content}"`);
    });
  } catch (error) {
    console.error("❌ Error running hybrid search:", error);
  } finally {
    client.release();
    await pool.end();
  }
}

// Test with a query
performHybridSearch("connection pool limit");
