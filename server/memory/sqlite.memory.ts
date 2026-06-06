import { IMemoryBackend } from "./memory.interface";
import { run, get, all } from "../db/database";
import { ConversationMessage } from "../models/schemas";
import crypto from "crypto";

export class SqliteMemoryBackend implements IMemoryBackend {
  async addUserMemory(userId: string, key: string, value: string): Promise<void> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await run(
      `INSERT INTO user_memories (id, user_id, key, value, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, key)
       DO UPDATE SET value = excluded.value, created_at = excluded.created_at`,
      [id, userId, key.trim(), value.trim(), now]
    );
  }

  async getUserMemory(userId: string): Promise<Record<string, string>> {
    const rows = await all<{ key: string; value: string }>(
      "SELECT key, value FROM user_memories WHERE user_id = ?",
      [userId]
    );
    const memoryRecord: Record<string, string> = {};
    for (const row of rows) {
      memoryRecord[row.key] = row.value;
    }
    return memoryRecord;
  }

  async wipeUserMemory(userId: string): Promise<void> {
    // Delete all records of this user for total privacy
    await run("DELETE FROM chats WHERE user_id = ?", [userId]);
    await run("DELETE FROM user_memories WHERE user_id = ?", [userId]);
    await run("DELETE FROM summaries WHERE user_id = ?", [userId]);
    await run("DELETE FROM evals WHERE user_id = ?", [userId]);
    await run("DELETE FROM flags WHERE user_id = ?", [userId]);
  }

  async saveChatMessage(userId: string, sessionId: string, role: "user" | "model", message: string): Promise<void> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await run(
      "INSERT INTO chats (id, user_id, session_id, role, message, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      [id, userId, sessionId, role, message, now]
    );
  }

  async getConversationHistory(userId: string): Promise<ConversationMessage[]> {
    return await all<ConversationMessage>(
      "SELECT * FROM chats WHERE user_id = ? ORDER BY created_at ASC",
      [userId]
    );
  }

  async getSummary(userId: string): Promise<string | null> {
    const row = await get<{ summary: string }>(
      "SELECT summary FROM summaries WHERE user_id = ?",
      [userId]
    );
    return row ? row.summary : null;
  }

  async saveSummary(userId: string, summary: string): Promise<void> {
    const now = new Date().toISOString();
    await run(
      `INSERT INTO summaries (user_id, summary, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(user_id)
       DO UPDATE SET summary = excluded.summary, updated_at = excluded.updated_at`,
      [userId, summary, now]
    );
  }
}
