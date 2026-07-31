import type { Express, Request, Response } from "express";
import { generateAnswer, ingestDocument } from "./services";

function hasString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export default function registerRoutes(app: Express): void {
  app.get("/health", (_req: Request, res: Response) => {
    res.json({ status: "ok" });
  });

  app.post("/api/documents", async (req: Request, res: Response) => {
    const { documentId, content, metadata = {} } = req.body as Record<string, unknown>;
    if (!hasString(documentId) || !hasString(content) || typeof metadata !== "object" || metadata === null || Array.isArray(metadata)) {
      res.status(400).json({ message: "documentId and content must be non-empty strings; metadata must be an object." });
      return;
    }
    try {
      const chunks = await ingestDocument(documentId.trim(), content.trim(), metadata as Record<string, unknown>);
      res.status(201).json({ documentId, chunks, message: "Document indexed successfully." });
    } catch (error) {
      console.error("Document ingestion failed:", error);
      res.status(500).json({ message: "Unable to index document." });
    }
  });

  app.post("/api/chat", async (req: Request, res: Response) => {
    const { message } = req.body as Record<string, unknown>;
    if (!hasString(message)) {
      res.status(400).json({ message: "message must be a non-empty string." });
      return;
    }
    try {
      const answer = await generateAnswer(message.trim());
      res.json({ answer });
    } catch (error) {
      console.error("Chat generation failed:", error);
      res.status(500).json({ message: "Unable to generate an answer." });
    }
  });
}
