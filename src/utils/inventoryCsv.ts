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
export const csvRows = z.array(csvRow).min(1).max(100).refine((rows) => new Set(rows.map((row) => row.reference)).size === rows.length);

export function parseInventory(text: string) {
  if (text.length > 200_000) throw new Error('CSV is larger than 200 KB');
  const records: unknown[] = parse(text, { columns: true, skip_empty_lines: true, bom: true, trim: true });
  const result = csvRows.safeParse(records);
  if (!result.success) throw new Error('Check required columns, year, status, and unique references. Import at most 100 rows.');
  return result.data;
}

export function writeCsv(name: string, rows: (string | number | null | undefined)[][]) {
  const quote = (value: string | number | null | undefined) => {
    const text = String(value ?? '');
    const safe = /^\s*[=+\-@\t\r\n]/.test(text) ? "'" + text : text;
    return '"' + safe.replace(/"/g, '""') + '"';
  };
  const blobUrl = URL.createObjectURL(new Blob([rows.map((row) => row.map(quote).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}
