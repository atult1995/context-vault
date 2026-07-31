# ContextVault

A small TypeScript API that indexes documents with Gemini embeddings, retrieves relevant chunks from PostgreSQL/pgvector, generates grounded answers through Groq, and caches repeated or similar questions.

## Prerequisites

- Node.js 20+
- Docker Desktop
- A Gemini API key and a Groq API key

## Run locally

1. Start the data services:

   ```bash
   docker run -d --name contextvault-postgres -e POSTGRES_PASSWORD=postgres -p 5432:5432 ankane/pgvector
   docker run -d --name contextvault-redis -p 6379:6379 redis:latest
   ```

2. Copy `.env.example` to `.env` and add your API keys. Do not commit `.env`.

3. Install dependencies and start the API:

   ```bash
   npm install
   npm run dev
   ```

The API starts at `http://localhost:3000`. Verify it with `GET /health`.

## API

Index a document. Uploading the same `documentId` replaces its previous chunks.

```bash
curl -X POST http://localhost:3000/api/documents `
  -H "Content-Type: application/json" `
  -d '{"documentId":"architecture_guide","content":"Our high-availability setup uses a primary PostgreSQL instance with synchronous replication to a standby server. Automatic failover is handled using Patroni and Consul to ensure minimal downtime. Additionally, we run nightly automated pg_dump backups stored in encrypted AWS S3 buckets with a 30-day retention policy."}'
```

Ask a question:

```bash
curl -X POST http://localhost:3000/api/chat `
  -H "Content-Type: application/json" `
  -d '{"message":"How do we handle database backups and failover?"}'
```

## Commands

- `npm run dev` — run with file watching.
- `npm start` — run once.
- `npm run typecheck` — validate the TypeScript source.

## Notes

- Redis stores exact-query answers for ten minutes; a small in-memory semantic cache handles close paraphrases during the current process lifetime.
- The database schema is initialized automatically on startup.
- The application uses 768-dimensional embeddings, matching the pgvector column definition.
