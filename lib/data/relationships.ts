import type { Relationship } from "@/lib/types";
import relationshipsJson from "@/data/relationships.json";

const relationships = relationshipsJson as Relationship[];

export async function getRelationships(): Promise<Relationship[]> {
  return relationships;
}

export async function getRelationshipsByTool(toolId: string): Promise<Relationship[]> {
  return relationships.filter((r) => r.source === toolId || r.target === toolId);
}
