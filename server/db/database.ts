import path from "path";
import fs from "fs";

// Support Cloud Run / Google Cloud read-only container filesystems by placing the database in the writable /tmp folder in production.
const isProduction = process.env.NODE_ENV === "production";
const DB_DIR = isProduction ? "/tmp" : path.join(process.cwd(), "data");

if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

// -------------------------------------------------------------
// Define interfaces for persistent JSON database backup/engine
// -------------------------------------------------------------
interface JsonDBData {
  chats: Array<{ id: string; user_id: string; session_id: string; role: string; message: string; created_at: string }>;
  user_memories: Array<{ id: string; user_id: string; key: string; value: string; created_at: string }>;
  summaries: Array<{ user_id: string; summary: string; updated_at: string }>;
  evals: Array<{ id: string; user_id: string; session_id: string; message: string; response: string; groundedness: number; relevance: number; confidence: number; flagged: number; reason: string; created_at: string }>;
  flags: Array<{ id: string; user_id: string; reason: string; message_content: string; agent_response: string; created_at: string }>;
}

class JsonFallbackDB {
  private filePath: string;
  private data: JsonDBData = {
    chats: [],
    user_memories: [],
    summaries: [],
    evals: [],
    flags: []
  };

  constructor(filePath: string) {
    this.filePath = filePath;
    this.load();
  }

  private load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const content = fs.readFileSync(this.filePath, "utf-8");
        const parsed = JSON.parse(content);
        this.data = {
          chats: Array.isArray(parsed.chats) ? parsed.chats : [],
          user_memories: Array.isArray(parsed.user_memories) ? parsed.user_memories : [],
          summaries: Array.isArray(parsed.summaries) ? parsed.summaries : [],
          evals: Array.isArray(parsed.evals) ? parsed.evals : [],
          flags: Array.isArray(parsed.flags) ? parsed.flags : []
        };
      }
    } catch (err) {
      console.error("Warning: Failed to load fallback JSON database. Starting fresh.", err);
    }
  }

  private save() {
    try {
      fs.writeFileSync(this.filePath, JSON.stringify(this.data, null, 2), "utf-8");
    } catch (err) {
      console.error("Error writing fallback JSON database to disk:", err);
    }
  }

  async run(sql: string, params: any[] = []): Promise<{ lastID: any; changes: any }> {
    const cleanSql = sql.replace(/\s+/g, " ").trim();
    
    if (cleanSql.includes("CREATE TABLE")) {
      return { lastID: null, changes: 0 };
    }

    if (cleanSql.includes("INSERT INTO user_memories")) {
      // Params: [id, userId, key, value, created_at]
      const [id, userId, key, value, created_at] = params;
      const index = this.data.user_memories.findIndex(
        m => m.user_id === userId && m.key.toLowerCase() === key.toLowerCase()
      );
      if (index !== -1) {
        this.data.user_memories[index].value = value;
        this.data.user_memories[index].created_at = created_at;
      } else {
        this.data.user_memories.push({ id, user_id: userId, key, value, created_at });
      }
      this.save();
      return { lastID: id, changes: 1 };
    }

    if (cleanSql.includes("DELETE FROM chats WHERE user_id = ?")) {
      const initialCount = this.data.chats.length;
      this.data.chats = this.data.chats.filter(c => c.user_id !== params[0]);
      this.save();
      return { lastID: null, changes: initialCount - this.data.chats.length };
    }

    if (cleanSql.includes("DELETE FROM user_memories WHERE user_id = ?")) {
      const initialCount = this.data.user_memories.length;
      this.data.user_memories = this.data.user_memories.filter(m => m.user_id !== params[0]);
      this.save();
      return { lastID: null, changes: initialCount - this.data.user_memories.length };
    }

    if (cleanSql.includes("DELETE FROM summaries WHERE user_id = ?")) {
      const initialCount = this.data.summaries.length;
      this.data.summaries = this.data.summaries.filter(m => m.user_id !== params[0]);
      this.save();
      return { lastID: null, changes: initialCount - this.data.summaries.length };
    }

    if (cleanSql.includes("DELETE FROM evals WHERE user_id = ?")) {
      const initialCount = this.data.evals.length;
      this.data.evals = this.data.evals.filter(m => m.user_id !== params[0]);
      this.save();
      return { lastID: null, changes: initialCount - this.data.evals.length };
    }

    if (cleanSql.includes("DELETE FROM flags WHERE user_id = ?")) {
      const initialCount = this.data.flags.length;
      this.data.flags = this.data.flags.filter(m => m.user_id !== params[0]);
      this.save();
      return { lastID: null, changes: initialCount - this.data.flags.length };
    }

    if (cleanSql.includes("INSERT INTO chats")) {
      // Params: [id, user_id, session_id, role, message, created_at]
      const [id, user_id, session_id, role, message, created_at] = params;
      this.data.chats.push({ id, user_id, session_id, role, message, created_at });
      this.save();
      return { lastID: id, changes: 1 };
    }

    if (cleanSql.includes("INSERT INTO summaries")) {
      // Params: [userId, summary, updated_at]
      const [user_id, summary, updated_at] = params;
      const index = this.data.summaries.findIndex(s => s.user_id === user_id);
      if (index !== -1) {
        this.data.summaries[index].summary = summary;
        this.data.summaries[index].updated_at = updated_at;
      } else {
        this.data.summaries.push({ user_id, summary, updated_at });
      }
      this.save();
      return { lastID: null, changes: 1 };
    }

    if (cleanSql.includes("INSERT INTO evals")) {
      // Params: [id, user_id, session_id, message, response, groundedness, relevance, confidence, flagged, reason, created_at]
      const [id, user_id, session_id, message, response, groundedness, relevance, confidence, flagged, reason, created_at] = params;
      this.data.evals.push({ id, user_id, session_id, message, response, groundedness, relevance, confidence, flagged, reason, created_at });
      this.save();
      return { lastID: id, changes: 1 };
    }

    if (cleanSql.includes("INSERT INTO flags")) {
      // Params: [id, user_id, reason, message_content, agent_response, created_at]
      const [id, user_id, reason, message_content, agent_response, created_at] = params;
      this.data.flags.push({ id, user_id, reason, message_content, agent_response, created_at });
      this.save();
      return { lastID: id, changes: 1 };
    }

    console.warn("JSON Database warning: unhandled RUN statement:", sql);
    return { lastID: null, changes: 0 };
  }

  async get(sql: string, params: any[] = []): Promise<any | undefined> {
    const cleanSql = sql.replace(/\s+/g, " ").trim();

    if (cleanSql.includes("SELECT summary FROM summaries WHERE user_id = ?")) {
      const [userId] = params;
      const found = this.data.summaries.find(s => s.user_id === userId);
      return found ? { summary: found.summary } : undefined;
    }

    console.warn("JSON Database warning: unhandled GET statement:", sql);
    return undefined;
  }

  async all(sql: string, params: any[] = []): Promise<any[]> {
    const cleanSql = sql.replace(/\s+/g, " ").trim();

    if (cleanSql.includes("SELECT key, value FROM user_memories WHERE user_id = ?")) {
      const [userId] = params;
      return this.data.user_memories
        .filter(m => m.user_id === userId)
        .map(m => ({ key: m.key, value: m.value }));
    }

    if (cleanSql.includes("SELECT * FROM chats WHERE user_id = ?")) {
      const [userId] = params;
      const filtered = this.data.chats.filter(c => c.user_id !== undefined && c.user_id === userId);
      return filtered.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    }

    if (cleanSql.includes("SELECT id, groundedness, relevance, confidence, flagged, reason, created_at FROM evals WHERE user_id = ?")) {
      const [userId] = params;
      const filtered = this.data.evals.filter(e => e.user_id === userId);
      return filtered.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    }

    if (cleanSql.includes("SELECT * FROM flags")) {
      return [...this.data.flags].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    }

    console.warn("JSON Database warning: unhandled ALL statement:", sql);
    return [];
  }
}

// -------------------------------------------------------------
// Attempt loading sqlite3 natively, handle errors transparently
// -------------------------------------------------------------
let db: any = null;
let fallbackEngine: JsonFallbackDB | null = null;
const DB_PATH = path.join(DB_DIR, "sales_agent.db");
const JSON_BACK_PATH = path.join(DB_DIR, "sales_agent_backup.json");

try {
  // Use lazy module load inside a try-catch block to completely prevent module-loader load crashes
  const sqlite3Raw = require("sqlite3");
  const sqlite3 = sqlite3Raw.verbose();
  db = new sqlite3.Database(DB_PATH);
  console.log("SUCCESS: Native sqlite3 loaded successfully.");
} catch (err) {
  console.warn("WARNING: Native SQLite could not be loaded or instantiated. Bootstrapping pure JS backup JSON database engine:", err);
  fallbackEngine = new JsonFallbackDB(JSON_BACK_PATH);
}

// -------------------------------------------------------------
// Public functions mapped automatically to active engine
// -------------------------------------------------------------
export function run(sql: string, params: any[] = []): Promise<{ lastID: any; changes: any }> {
  if (fallbackEngine) {
    return fallbackEngine.run(sql, params);
  }
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (this: any, err: Error | null) {
      if (err) reject(err);
      else resolve({ lastID: this?.lastID, changes: this?.changes });
    });
  });
}

export function get<T>(sql: string, params: any[] = []): Promise<T | undefined> {
  if (fallbackEngine) {
    return fallbackEngine.get(sql, params);
  }
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err: Error | null, row: any) => {
      if (err) reject(err);
      else resolve(row as T | undefined);
    });
  });
}

export function all<T>(sql: string, params: any[] = []): Promise<T[]> {
  if (fallbackEngine) {
    return fallbackEngine.all(sql, params);
  }
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err: Error | null, rows: any[]) => {
      if (err) reject(err);
      else resolve(rows as T[]);
    });
  });
}

export async function initializeDatabase() {
  if (fallbackEngine) {
    console.log("Initializing in-memory/JSON backup database system at:", JSON_BACK_PATH);
    return;
  }

  console.log("Initializing native SQLite database at:", DB_PATH);

  // Table: chats (for raw historical logs of every message)
  await run(`
    CREATE TABLE IF NOT EXISTS chats (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `);

  // Table: user_memories (explicit, key-value semantic notes about the user)
  await run(`
    CREATE TABLE IF NOT EXISTS user_memories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      key TEXT NOT NULL,
      value TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, key)
    )
  `);

  // Table: summaries (compress older user chat histories to save tokens)
  await run(`
    CREATE TABLE IF NOT EXISTS summaries (
      user_id TEXT PRIMARY KEY,
      summary TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);

  // Table: evals (tracks structured self-assessment metrics for analytical metrics)
  await run(`
    CREATE TABLE IF NOT EXISTS evals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      message TEXT NOT NULL,
      response TEXT NOT NULL,
      groundedness REAL NOT NULL,
      relevance REAL NOT NULL,
      confidence REAL NOT NULL,
      flagged INTEGER NOT NULL DEFAULT 0,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `);

  // Table: flags (independent review log for automated helpdesk alert/routing)
  await run(`
    CREATE TABLE IF NOT EXISTS flags (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      message_content TEXT NOT NULL,
      agent_response TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `);

  console.log("Database tables initialized successfully.");
}
