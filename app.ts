import "dotenv/config";
import express from "express";
import { closeRedis, connectRedis, initDB } from "./services";
import registerRoutes from "./express-app";
import { insertDataToDB } from "./insert-dummy-data";

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));

registerRoutes(app);

app.use(
  (
    error: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    console.error("Unhandled request error:", error);
    res.status(500).json({ message: "Internal server error" });
  },
);

async function startServer() {
  await initDB();
  //await insertDataToDB();
  await connectRedis();

  const port = Number(process.env.PORT ?? 3000);
  const server = app.listen(port, () => {
    console.log(`ContextVault API listening on http://localhost:${port}`);
  });

  const shutdown = async () => {
    console.log("Shutting down gracefully...");
    server.close();
    await closeRedis();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

startServer().catch((error: unknown) => {
  console.error("Server startup failed:", error);
  process.exit(1);
});
