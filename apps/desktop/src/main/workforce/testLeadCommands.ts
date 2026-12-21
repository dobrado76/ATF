import { getTestCase, saveTestCase, type TestCasePriority } from '@mmg/domain/testing';
import type { FailureCause } from '@mmg/domain/workforce';

export function parseTestCaseRename(text: string): { id: string; title: string } | undefined {
  const match = /^(?:please\s+)?rename\s+(?:(?:test\s+)?case\s+)?(TC-[a-z0-9_-]+)\s+to\s+(.+)$/i.exec(text.trim());
  if (!match) return undefined;
  const title = match[2]!.trim().replace(/^(["'])(.*)\1$/, '$2').trim();
  return title ? { id: match[1]!.toUpperCase(), title } : undefined;
}

export function parseTestCasePriority(text: string): { id: string; priority: TestCasePriority } | undefined {
  const match = /^(?:please\s+)?set\s+(?:(?:test\s+)?case\s+)?(TC-[a-z0-9_-]+)\s+priority\s+to\s+(critical|high|medium|low)\s*$/i.exec(text.trim());
  return match ? { id: match[1]!.toUpperCase(), priority: match[2]!.toLowerCase() as TestCasePriority } : undefined;
}

export function parseTestCaseDescription(text: string): { id: string; description: string } | undefined {
  const match = /^(?:please\s+)?set\s+(?:(?:test\s+)?case\s+)?(TC-[a-z0-9_-]+)\s+description\s+to\s+([\s\S]+)$/i.exec(text.trim());
  if (!match) return undefined;
  const description = match[2]!.trim().replace(/^(["'])([\s\S]*)\1$/, '$2').trim();
  return description ? { id: match[1]!.toUpperCase(), description } : undefined;
}

export function parseTestCaseRunRequest(text: string): { id: string } | undefined {
  const match = /^(?:please\s+)?run\s+(?:(?:test\s+)?case\s+)?(TC-[a-z0-9_-]+)[.!]?$/i.exec(text.trim());
  return match ? { id: match[1]!.toUpperCase() } : undefined;
}

export function parseTestCaseDeleteRequest(text: string): { id: string } | undefined {
  const match = /^(?:please\s+)?delete\s+(?:(?:test\s+)?case\s+)?(TC-[a-z0-9_-]+)[.!]?$/i.exec(text.trim());
  return match ? { id: match[1]!.toUpperCase() } : undefined;
}

export function testCaseExists(root: string, id: string): boolean {
  return Boolean(getTestCase(root, id));
}

export function parseFailureConfirmation(text: string): { taskId: string; cause: FailureCause; evidence: string } | undefined {
  const match = /^(?:please\s+)?confirm\s+(?:failure\s+)?(MMG-TASK-[a-z0-9_-]+)\s+as\s+(atf_defect|nx_defect|broken_test|worker_problem|flaky|inconclusive)\s+because\s+(.+)$/i.exec(text.trim());
  if (!match) return undefined;
  return { taskId: match[1]!.toUpperCase(), cause: match[2]!.toLowerCase() as FailureCause, evidence: match[3]!.trim() };
}

export function renameTestCase(root: string, input: { id: string; title: string }): string {
  const existing = getTestCase(root, input.id);
  if (!existing) return `Test case ${input.id} was not found. No changes were made.`;
  const saved = saveTestCase(root, { ...existing, title: input.title });
  if (!saved.ok) return `Could not rename ${input.id}: ${saved.errors.join(' ')} No changes were made.`;
  return `Renamed test case ${saved.testCase.id} to “${saved.testCase.title}”.`;
}

export function setTestCasePriority(root: string, input: { id: string; priority: TestCasePriority }): string {
  const existing = getTestCase(root, input.id);
  if (!existing) return `Test case ${input.id} was not found. No changes were made.`;
  const saved = saveTestCase(root, { ...existing, priority: input.priority });
  if (!saved.ok) return `Could not update ${input.id}: ${saved.errors.join(' ')} No changes were made.`;
  return `Set test case ${saved.testCase.id} priority to ${saved.testCase.priority}.`;
}

export function setTestCaseDescription(root: string, input: { id: string; description: string }): string {
  const existing = getTestCase(root, input.id);
  if (!existing) return `Test case ${input.id} was not found. No changes were made.`;
  const saved = saveTestCase(root, { ...existing, description: input.description });
  if (!saved.ok) return `Could not update ${input.id}: ${saved.errors.join(' ')} No changes were made.`;
  return `Updated test case ${saved.testCase.id} description.`;
}
