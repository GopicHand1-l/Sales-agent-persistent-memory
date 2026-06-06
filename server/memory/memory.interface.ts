import { ConversationMessage, MemoryRecord } from "../models/schemas";

export interface IMemoryBackend {
  /**
   * Adds or updates a specific chunk of structured fact/memory about the user.
   */
  addUserMemory(userId: string, key: string, value: string): Promise<void>;

  /**
   * Retreives all structured factual memories stored for a specific user ID.
   * Returns a key-value record of facts (e.g. { "ss_preference": "Requires SSO", "org_size": "25 users" })
   */
  getUserMemory(userId: string): Promise<Record<string, string>>;

  /**
   * Deletes all memories and historic data for a specific user ID (GDPR compliant reset).
   */
  wipeUserMemory(userId: string): Promise<void>;

  /**
   * Saves a message (either user query or model response) to the persistent chat table.
   */
  saveChatMessage(userId: string, sessionId: string, role: "user" | "model", message: string): Promise<void>;

  /**
   * Retrieves full chronologically sorted conversation logs for a user ID.
   */
  getConversationHistory(userId: string): Promise<ConversationMessage[]>;

  /**
   * Gets the compressed summaries of older user activities to save tokens in prompt windows.
   */
  getSummary(userId: string): Promise<string | null>;

  /**
   * Saves or updates the compressed summary of old user interactions.
   */
  saveSummary(userId: string, summary: string): Promise<void>;
}
