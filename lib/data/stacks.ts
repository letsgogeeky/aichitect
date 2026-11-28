import type { Stack } from "@/lib/types";
import stacksJson from "@/data/stacks.json";

const stacks = stacksJson as Stack[];

export async function getStacks(): Promise<Stack[]> {
  return stacks;
}

export async function getStackById(id: string): Promise<Stack | null> {
  return stacks.find((s) => s.id === id) ?? null;
}
