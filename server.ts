import express from "express";
import path from "path";
import fs from "fs";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { initializeDatabase } from "./server/db/database";
import apiRouter from "./server/api/routes";

// Load local environmental secrets (.env file)
dotenv.config();

const PORT = 3000;
const HOST = "0.0.0.0";

async function startServer() {
  console.log("Starting Sales Assistant Agent App server...");

  // 1. Initialize SQLite Database Tables
  try {
    await initializeDatabase();
  } catch (err) {
    console.error("FATAL: Failed to initialize SQLite database! Exiting...", err);
    process.exit(1);
  }

  const app = express();

  // 2. Wire up Middlewares
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Request logger for API calls
  app.use((req, res, next) => {
    console.log(`[HTTP] ${req.method} ${req.url} - IP: ${req.ip}`);
    next();
  });

  // 3. Mount Backend API Router
  // We place routes before Vite middleware so the API handles requests directly
  app.use("/api", apiRouter);

  // Fallback direct root endpoints for easy testing
  app.use("/health", (req, res) => { res.redirect("/api/health"); });
  app.use("/catalog", (req, res) => { res.redirect("/api/catalog"); });
  app.use("/flags", (req, res) => { res.redirect("/api/flags"); });

  // 4. Mount Vite / Static Asset handler depending on environment
  if (process.env.NODE_ENV !== "production") {
    console.log("Development Mode: Spawning Vite Express middleware...");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    console.log("Production Mode: Serving static client-side bundle...");
    // Support loading assets dynamically in bundling environments
    const distPathCwd = path.join(process.cwd(), "dist");
    const distPathDirname = __dirname; // Inside dist/server.cjs, __dirname is the dist folder
    const safeDistPath = fs.existsSync(path.join(distPathCwd, "index.html"))
      ? distPathCwd 
      : distPathDirname;

    console.log("Serving static assets from:", safeDistPath);
    app.use(express.static(safeDistPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(safeDistPath, "index.html"));
    });
  }

  // 5. Start HTTP Listener bounding to strictly required container Port
  app.listen(PORT, HOST, () => {
    console.log(`===============================================`);
    console.log(`  Sales Agent backend running at port ${PORT}`);
    console.log(`  Local Address: http://localhost:${PORT}`);
    console.log(`  Target Ingress Host: 0.0.0.0`);
    console.log(`===============================================`);
  });
}

startServer();
