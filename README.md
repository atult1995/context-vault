# context-vault

An enterprise-grade, high-performance RAG (Retrieval-Augmented Generation) microservice and autonomous AI Agent platform built with TypeScript, Node.js, PostgreSQL (pgvector), Redis, and Llama 3.1.

context-vault solves the key limitations of standard RAG pipelines—slow retrieval speeds, lack of exact keyword precision, vulnerable LLM prompts, and unstructured model outputs—by introducing Hybrid Search (Vector + Full-Text), Redis Semantic Caching, Dual-Layer Guardrails, and Autonomous Tool Orchestration.

## 🏛️ System Architecture

```text
┌────────────────────────┐
│ Incoming User Query   │
└───────────┬────────────┘
            │
            ▼
┌──────────────────────────────────┐
│ Input Guardrail (Safety)        │
│ • Regex / Injection Screening   │
└─────────────────┬────────────────┘
                  │
              [ Passed Safety Check ]
                  │
                  ▼
┌──────────────────────────────────┐
│ Redis In-Memory Cache           │
└─────────┬────────────────┬───────┘
          │                │
 [ Cache Hit ]      [ Cache Miss ]
(< 1ms Response)   (Proceed to Agent)
          │                │
          ▼                ▼
┌──────────────────┐   ┌──────────────────────────────────┐
│ Return Response │   │ Llama 3.1 ReAct Agent           │
└──────────────────┘   │ (Autonomous Tool Selection)    │
                       └────────────────┬─────────────────┘
                                        │
                                   [ Trigger Hybrid Tool ]
                                        │
                                        ▼
┌──────────────────────────────────┐
│ PostgreSQL Engine (pgvector)    │
│ • 768d Vector Search (HNSW)     │
│ • Full-Text Keyword Search(GIN)│
│ • Reciprocal Rank Fusion (RRF) │
└────────────────┬─────────────────┘
                 │
            [ Context Retrieved ]
                 │
                 ▼
┌──────────────────────────────────┐
│ Output Guardrail (Validation)   │
│ • Zod Schema Enforcement       │
└────────────────┬─────────────────┘
                 │
                 ▼
┌──────────────────┐
│ Return Response │
└──────────────────┘
```

## ✨ Key Technical Features

1. Hybrid Search Engine (Vector + Full-Text)
   - Dense Semantic Search: Generates 768-dimensional embeddings using Gemini API and queries PostgreSQL via pgvector.
   - Sparse Keyword Search: Uses PostgreSQL native Full-Text Search (to_tsvector and to_tsquery) to match exact technical tokens, error codes, and IDs.
   - Reciprocal Rank Fusion (RRF): Blends vector proximity and keyword ranks using relative positional scoring.

   RRF Score:
   - 60 + Vector Rank
   - 1
   - 60 + Text Rank
   - 1

2. High-Performance Indexing & Sub-Millisecond Caching
   - HNSW Vector Graph Indexing: Uses vector_cosine_ops (m = 16, ef_construction = 64) for fast Approximate Nearest Neighbor (ANN) search.
   - GIN Inverted Indexes: Indexes full-text search vectors for sub-10ms database evaluation.
   - Redis In-Memory Semantic Caching: Bypasses LLM and database roundtrips for recurring queries, dropping latency from ~850ms to 0.78ms (over 1,000x speedup).

3. Production Safety Guardrails
   - Deterministic Input Screening: Intercepts prompt injection attacks, jailbreaks, and malicious SQL sequences before hitting LLM or database APIs.
   - Structured Output Validation: Enforces strict JSON schemas using Zod to prevent model hallucinations and unstructured outputs.

4. Autonomous ReAct Agent Loop
   - Powered by Llama 3.1 (8B Instant) via Groq.
   - Uses the ReAct (Reasoning + Acting) paradigm to dynamically select tools (lookupDatabase, calculateMath), evaluate tool observations, and chain execution steps autonomously.

## 🛠️ Tech Stack & Dependencies

| Category           | Technology / Library                               |
| ------------------ | -------------------------------------------------- |
| Language & Runtime | TypeScript, Node.js (tsx)                          |
| LLM & Embeddings   | Groq (Llama 3.1 8B), Google Gemini (@google/genai) |
| Primary Database   | PostgreSQL, pgvector extension                     |
| In-Memory Cache    | Redis, ioredis                                     |
| Schema Validation  | Zod                                                |
| Database Client    | pg, pgvector/pg                                    |

## 🚀 Getting Started

### Prerequisites

- Node.js (v18+)
- Docker Desktop (for running PostgreSQL with pgvector and Redis)

### 1. Clone the Repository

```bash
git clone https://github.com/atult1995/context-vault.git
cd context-vault
npm install
```

### 2. Start Infrastructure Containers via Docker

PostgreSQL with pgvector:

```bash
docker run -d --name pgvector-db -p 5432:5432 -e POSTGRES_PASSWORD=postgres ankane/pgvector:latest
```

Redis Cache:

```bash
docker run -d --name redis-cache -p 6379:6379 redis:alpine
```

### 3. Configure Environment Variables

Create a .env file in the project root:

```env
GROQ_API_KEY=your_groq_api_key_here
GEMINI_API_KEY=your_gemini_api_key_here
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postgres
REDIS_URL=redis://localhost:6379
```

### 4. Seed the Database & Build Indexes

Run the ingestion script to initialize the database schema, enable the vector extension, insert embeddings, and build HNSW and GIN indexes:

```bash
npx tsx .\ingest.ts
```

## 💻 Execution & Benchmarking

Run the Autonomous Agent (with Guardrails & Tools):

```bash
npx tsx .\agent-demo.ts
```

Benchmark Database Query Latency (EXPLAIN ANALYZE):

```bash
npx tsx .\benchmark.ts
```

Benchmark Redis Semantic Caching:

```bash
npx tsx .\cache-demo.ts
```

## 📊 Performance Benchmarks

| Operation                   | Latency (ms) | Execution Details                      |
| --------------------------- | -----------: | -------------------------------------- |
| Redis Cache Hit             |      0.78 ms | Served directly from Redis memory      |
| PostgreSQL Hybrid Search    |      6.43 ms | Combined HNSW Vector + GIN Text Search |
| Gemini Embedding Generation |      ~770 ms | Remote API embedding generation        |
| Cold Start (Full Pipeline)  |      ~845 ms | End-to-end execution on cache miss     |

## 📂 Repository Structure

```text
context-vault/
├── agent-demo.ts # Main ReAct AI Agent with tool chaining & guardrails
├── guardrails.ts # Input prompt injection screening & Zod output validation
├── hybrid-search.ts # PostgreSQL Hybrid Search implementation (Vector + FTS + RRF)
├── ingest.ts # Database migration, Gemini embedding pipeline, and index setup
├── benchmark.ts # Query plan evaluation and latency benchmarking script
├── cache-demo.ts # Redis caching integration & performance test
├── db.ts # PostgreSQL connection pool configuration
├── services.ts # Gemini API embedding service client
└── README.md # Documentation
```
