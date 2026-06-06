import { SqliteMemoryBackend } from "./sqlite.memory";
import { IMemoryBackend } from "./memory.interface";

/**
 * Global Swappable Memory Service.
 * To migrate from SQLite to Postgres or Mem0 at scale, you only need to implement IMemoryBackend
 * and swap out the instantiated class here.
 */
export const memoryService: IMemoryBackend = new SqliteMemoryBackend();
export type { IMemoryBackend } from "./memory.interface";
export { SqliteMemoryBackend };
