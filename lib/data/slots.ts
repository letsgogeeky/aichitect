import type { Slot } from "@/lib/types";
import slotsJson from "@/data/slots.json";

const slots = slotsJson as Slot[];

export async function getSlots(): Promise<Slot[]> {
  return slots;
}

export async function getSlotById(id: string): Promise<Slot | null> {
  return slots.find((s) => s.id === id) ?? null;
}
