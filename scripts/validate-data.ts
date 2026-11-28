/**
 * Validate data/*.json integrity: no orphaned tool references, and scope +
 * lifecycle metadata on every tool and stack. No database involved — the JSON
 * files are the catalog's source of truth.
 *
 * Usage: make seed-validate
 */

import type { Tool, Stack, Slot, Relationship } from "../lib/types";
import toolsData from "../data/tools.json";
import stacksData from "../data/stacks.json";
import relationshipsData from "../data/relationships.json";
import slotsData from "../data/slots.json";

const tools = toolsData as Tool[];
const stacks = stacksData as Stack[];
const slots = slotsData as Slot[];
const relationships = relationshipsData as Relationship[];

const toolIds = new Set(tools.map((t) => t.id));
const failures: string[] = [];

for (const r of relationships) {
  if (!toolIds.has(r.source)) failures.push(`relationship source "${r.source}"`);
  if (!toolIds.has(r.target)) failures.push(`relationship target "${r.target}"`);
}
for (const s of stacks) {
  for (const id of s.tools) {
    if (!toolIds.has(id)) failures.push(`stack "${s.id}" → tool "${id}"`);
  }
}
for (const s of slots) {
  for (const id of s.tools) {
    if (!toolIds.has(id)) failures.push(`slot "${s.id}" → tool "${id}"`);
  }
}
for (const t of tools) {
  if (t.scope !== "ai-native" && t.scope !== "substrate") {
    failures.push(`tool "${t.id}" — invalid or missing scope (must be ai-native | substrate)`);
  }
  if (!Array.isArray(t.lifecycle_phases)) {
    failures.push(`tool "${t.id}" — missing lifecycle_phases array`);
  }
}
for (const s of stacks) {
  if (s.track !== "development" && s.track !== "runtime" && s.track !== "specialized") {
    failures.push(`stack "${s.id}" — invalid or missing track`);
  }
  if (!Array.isArray(s.phases)) {
    failures.push(`stack "${s.id}" — missing phases array`);
  }
}

if (failures.length > 0) {
  console.error(`\n${failures.length} validation failure(s):\n`);
  failures.forEach((f) => console.error(`  • ${f}`));
  process.exit(1);
}

const archivedCount = tools.filter((t) => t.archived).length;
const substrateCount = tools.filter((t) => t.scope === "substrate").length;
console.log(
  `✓ tools:         ${tools.length} (${substrateCount} substrate, ${archivedCount} archived)`
);
console.log(`✓ stacks:        ${stacks.length}`);
console.log(`✓ slots:         ${slots.length}`);
console.log(`✓ relationships: ${relationships.length}`);
console.log(`✓ No orphaned references`);
console.log(`✓ Scope + lifecycle metadata present on every tool and stack`);
console.log("\nValidation passed.");
