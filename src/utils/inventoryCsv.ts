import { parse } from 'csv-parse/browser/esm/sync';
import { z } from 'zod';

export const csvHeaders = ['reference', 'titleEn', 'titleJa', 'make', 'model', 'year', 'stock', 'publication'] as const;
export const csvRow = z.object({
  reference: z.string().trim().min(1).max(100),
  titleEn: z.string().trim().min(1).max(200),
  titleJa: z.string().trim().max(200).default(''),
  make: z.string().trim().max(120).default(''),
  model: z.string().trim().max(120).default(''),
  year: z.union([z.literal(''), z.string().regex(/^\d{4}$/).refine((x) => Number(x) >= 1800 && Number(x) <= 2200)]).default(''),
  stock: z.enum(['available','reserved','sold','unknown']).default('unknown'),
  publication: z.enum(['published','draft','archived']).default('draft'),
});
export const csvRows = z.array(csvRow).min(1).max(100);
export const csvMaxBytes = 200_000;

type CsvIssue = 'size' | 'encoding' | 'syntax' | 'headers' | 'rows' | 'value';
export class InventoryCsvError extends Error {
  constructor(readonly issue: CsvIssue, readonly row?: number, readonly column?: string) {
    super(issue);
  }
}

export function parseInventory(input: string | ArrayBuffer) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  if (bytes.byteLength > csvMaxBytes) throw new InventoryCsvError('size');
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw new InventoryCsvError('encoding'); }
  const known = new Set<string>(csvHeaders);
  let records: unknown[];
  try {
    records = parse(text, {
      columns: (headers: string[]) => {
        if (headers.some((header) => !known.has(header)) || new Set(headers).size !== headers.length ||
            !headers.includes('reference') || !headers.includes('titleEn')) throw new InventoryCsvError('headers', 1);
        return headers;
      },
      skip_empty_lines: true, bom: true, trim: true, to: 101,
    });
  } catch (error) {
    if (error instanceof InventoryCsvError) throw error;
    const line = (error as { lines?: unknown } | null)?.lines;
    throw new InventoryCsvError('syntax', typeof line === 'number' ? line : undefined);
  }
  if (!records.length || records.length > 100) throw new InventoryCsvError('rows');
  return records.map((record, index) => {
    const result = csvRow.safeParse(record);
    if (!result.success) throw new InventoryCsvError('value', index + 2, String(result.error.issues[0].path[0] ?? ''));
    return result.data;
  });
}

export function serializeCsv(rows: (string | number | null | undefined)[][]) {
  const quote = (value: string | number | null | undefined) => {
    const text = String(value ?? '');
    const trimmed = text.trimStart();
    const prefix = text.slice(0, text.length - trimmed.length + 1);
    const startsWithControl = Array.from(prefix).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);
    const safe = startsWithControl || /^[=+\-@]/.test(trimmed) ? "'" + text : text;
    return '"' + safe.replace(/"/g, '""') + '"';
  };
  return '\uFEFF' + rows.map((row) => row.map(quote).join(',')).join('\r\n') + '\r\n';
}

export function writeCsv(name: string, rows: (string | number | null | undefined)[][]) {
  const blobUrl = URL.createObjectURL(new Blob([serializeCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}
