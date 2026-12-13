import { itemsTouchedBy, type CoverageReport, type InterfaceInventory, type InventoryItem } from './inventory.js';

export function documentationPages(
  inventory: InterfaceInventory,
  existingMarkdown: string,
  limit = 25,
): { pages: Array<{ relativePath: string; markdown: string }>; remaining: number } {
  const missing = inventory.items.filter((item) => !existingMarkdown.includes(item.id));
  const pages = missing.slice(0, limit).map((item) => ({
    relativePath: `projects/ATF/${item.id.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')}.md`,
    markdown: `---
id: ${item.id}
title: ${item.name}
type: interface
status: unknown
scope: organization
inventoryId: ${item.id}
verification: untested
revision: ${inventory.revision}
sources: []
---

# ${item.name}

Discovered by a static ${item.kind} scan of \`${item.source}\`.
This page does not claim the operation works. Verification is still required.
Repository discovery is incomplete, so this page is not a complete description of Automated Testing Framework.
`,
  }));
  return { pages, remaining: Math.max(0, missing.length - pages.length) };
}

/** Completeness is unmet inventory items and failed checks, not a model's confidence. */
export function documentationComplete(report: CoverageReport, contradictionCount: number): { complete: boolean; reason: string } {
  if (report.interface.undocumented.length > 0) {
    return { complete: false, reason: `${report.interface.undocumented.length} discovered interfaces have no page.` };
  }
  if (contradictionCount > 0) {
    return { complete: false, reason: 'A contradiction is still open.' };
  }
  if (report.behavioral.unverified.length > 0) {
    return { complete: false, reason: `${report.behavioral.unverified.length} documented interfaces are still awaiting verification.` };
  }
  return { complete: true, reason: 'Every discovered item has a page and a verification record. Discovery itself remains incomplete.' };
}

export function citingPages(pages: readonly { relativePath: string; markdown: string }[], items: readonly InventoryItem[]): string[] {
  return pages.filter((page) => items.some((item) => page.markdown.includes(item.id))).map((page) => page.relativePath);
}

/** A file change flags only the pages that cite the inventory items from that path. */
export function maintenanceTargets(
  inventory: InterfaceInventory,
  pages: readonly { relativePath: string; markdown: string }[],
  changedPaths: readonly string[],
): string[] {
  return citingPages(pages, itemsTouchedBy(inventory.items, changedPaths));
}
