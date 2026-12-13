/**
 * Data-driven interpolation for cases and flows.
 * Rows are applied independently; a failed row does not mutate later rows' templates.
 */
import type { TestCase } from './types.js';

export function interpolateDataTemplate(
  template: string | undefined,
  row: Record<string, string>,
): string {
  if (!template) return '';
  return template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_all, key: string) => {
    const value = row[key];
    return value !== undefined ? value : `{{${key}}}`;
  });
}

export function interpolateRecord(
  rec: Record<string, string>,
  row: Record<string, string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(rec)) {
    out[k] = interpolateDataTemplate(v, row);
  }
  return out;
}

export function expandDataRows(
  columns: string[] | undefined,
  rows: Array<Record<string, string>> | undefined,
): Array<{ index: number; label: string; row: Record<string, string> }> {
  if (!rows?.length) return [{ index: 0, label: 'default', row: {} }];
  return rows.map((row, index) => {
    const first = columns?.[0] ? row[columns[0]] : undefined;
    return {
      index,
      label: first ? `row ${index + 1} (${first})` : `row ${index + 1}`,
      row,
    };
  });
}

export function applyDataRowToNxCase(tc: TestCase, row: Record<string, string>, label: string): TestCase {
  const drawing = interpolateDataTemplate(tc.nxSpec?.drawingFile, row) || tc.nxSpec?.drawingFile;
  return {
    ...tc,
    title: label ? `${tc.title} [${label}]` : tc.title,
    nxSpec: tc.nxSpec
      ? {
          ...tc.nxSpec,
          drawingFile: drawing || tc.nxSpec.drawingFile,
          actions: tc.nxSpec.actions.map((a) => ({
            ...a,
            drawingFile: a.drawingFile ? interpolateDataTemplate(a.drawingFile, row) : a.drawingFile,
            command: a.command ? interpolateDataTemplate(a.command, row) : a.command,
            optionName: a.optionName ? interpolateDataTemplate(a.optionName, row) : a.optionName,
            optionValue:
              typeof a.optionValue === 'string' ? interpolateDataTemplate(a.optionValue, row) : a.optionValue,
            outputFile: a.outputFile ? interpolateDataTemplate(a.outputFile, row) : a.outputFile,
          })),
        }
      : tc.nxSpec,
    dataRows: undefined,
  };
}

export function parseDataTable(text: string): { columns: string[]; rows: Array<Record<string, string>> } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { columns: [], rows: [] };
  const split = (line: string) => line.split(/[,\t]/).map((c) => c.trim());
  const columns = split(lines[0]!);
  const rows = lines.slice(1).map((line) => {
    const cells = split(line);
    const rec: Record<string, string> = {};
    columns.forEach((col, i) => {
      rec[col] = cells[i] ?? '';
    });
    return rec;
  });
  return { columns, rows };
}

export function formatDataTable(columns: string[] | undefined, rows: Array<Record<string, string>> | undefined): string {
  if (!columns?.length) return '';
  const header = columns.join(',');
  const body = (rows ?? []).map((row) => columns.map((c) => row[c] ?? '').join(',')).join('\n');
  return body ? `${header}\n${body}` : header;
}
