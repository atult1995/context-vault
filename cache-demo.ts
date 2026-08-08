import dotenv from "dotenv";
import Redis from "ioredis";
import { pool } from "./db";
import pgvector from "pgvector/pg";
import { getEmbedding } from "./services";

dotenv.config();

// Connect to local Redis container
const redis = new Redis({
  host: "localhost",
  port: 6379,
});

async function cachedHybridSearch(userQuery: string) {
  const cacheKey = `search:${userQuery.toLowerCase().trim()}`;

  console.log(`\n==================================================`);
  console.log(`🔎 Searching: "${userQuery}"`);
  console.log(`==================================================`);

  const startTime = performance.now();

  try {
    // 1. CHECK REDIS CACHE FIRST
    const cachedResult = await redis.get(cacheKey);

    if (cachedResult) {
      const elapsed = (performance.now() - startTime).toFixed(2);
      console.log(`⚡ [REDIS CACHE HIT!] Returned response in ${elapsed} ms`);
      console.log(`📦 Data:`, JSON.parse(cachedResult));
      return;
    }

    // 2. CACHE MISS: GENERATE EMBEDDING & QUERY POSTGRES
    console.log(`🐢 [CACHE MISS] Querying API & Database...`);
    const queryEmbedding = await getEmbedding(userQuery);

    const client = await pool.connect();
    try {
      await pgvector.registerTypes(client);

      const hybridQuery = `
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
        LIMIT 1;
      `;

      const result = await client.query(hybridQuery, [
        pgvector.toSql(queryEmbedding),
        userQuery,
      ]);

      const responsePayload = {
        found: result.rows.length > 0,
        content: result.rows[0]?.content || "No record found.",
      };

      // 3. STORE IN REDIS WITH A 60-SECOND EXPIRATION (TTL)
      await redis.set(cacheKey, JSON.stringify(responsePayload), "EX", 60);

      const elapsed = (performance.now() - startTime).toFixed(2);
      console.log(`✅ [DB RESOLVED] Completed and cached in ${elapsed} ms`);
      console.log(`📦 Data:`, responsePayload);
    } finally {
      client.release();
    }
  } catch (error) {
    console.error("❌ Cache Search Error:", error);
  }
}

async function runCacheBenchmark() {
  const query = "database connection pool limit";

  // Run #1: Cold Start (Cache Miss -> DB Query)
  await cachedHybridSearch(query);

  // Run #2: Warm Start (Cache Hit -> Redis)
  await cachedHybridSearch(query);

  await pool.end();
  redis.disconnect();
}

runCacheBenchmark();
