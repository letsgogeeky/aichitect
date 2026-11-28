import { getDb, runInBackground, schema } from "@/lib/db";

interface McpEvent {
  tool: string;
  duration_ms: number;
  success: boolean;
  tool_count?: number;
  skipped_count?: number;
}

/**
 * Fire-and-forget MCP event logger. Never throws — logging must never block or
 * break a tool response.
 */
export function logMcpEvent(event: McpEvent): void {
  const db = getDb();
  if (!db) return;
  runInBackground("mcp-log", db.insert(schema.mcpEvents).values(event));
}
