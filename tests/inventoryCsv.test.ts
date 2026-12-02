import { describe, expect, it } from 'vitest';
import { InventoryCsvError, parseInventory, serializeCsv } from '../src/utils/inventoryCsv';
import { currencyMinorDigits, displayMinorAmount, minorUnitAmount } from '../src/utils/business';

describe('inventory CSV', () => {
  it('reads a UTF-8 BOM, reordered known headers, quoted text and missing optional columns', () => {
    const csv = '\uFEFFtitleJa,titleEn,reference\r\n"建設機械\n仕様","Hoist, Model ""A""",LIFT-7\r\n';
    expect(parseInventory(csv)).toEqual([{
      reference: 'LIFT-7', titleEn: 'Hoist, Model "A"', titleJa: '建設機械\n仕様',
      make: '', model: '', year: '', stock: 'unknown', publication: 'draft',
    }]);
  });

  it('rejects invalid encoding, headers, row counts, values and oversized UTF-8', () => {
    const bytes = Uint8Array.of(0xc3, 0x28).buffer;
    expect(() => parseInventory(bytes)).toThrow(expect.objectContaining({ issue: 'encoding' }));
    for (const headers of ['reference,reference,titleEn', 'reference,titleEn,extra', 'reference,titleJa']) {
      expect(() => parseInventory(headers + '\r\nA,B,C\r\n')).toThrow(expect.objectContaining({ issue: 'headers', row: 1 }));
    }
    expect(() => parseInventory('reference,titleEn,year\nA,Title,1700')).toThrow(expect.objectContaining({ row: 2, column: 'year' }));
    expect(() => parseInventory('reference,titleEn\n' + 'A,Title\n'.repeat(101))).toThrow(expect.objectContaining({ issue: 'rows' }));
    expect(() => parseInventory('重'.repeat(70_000))).toThrow(expect.objectContaining({ issue: 'size' }));
    expect(() => parseInventory('reference,titleEn\nA,"unclosed\n')).toThrow(InventoryCsvError);
  });

  it('neutralizes formula prefixes and retains apostrophes when importing an export', () => {
    const csv = serializeCsv([['reference', 'titleEn', 'titleJa'], ['A', '  =SUM(A1)', '日本語,"引用"'], ['B', '\t@command', '説明']]);
    expect(csv).toMatch(/^\uFEFF.*\r\n/);
    expect(csv).toContain('"\'  =SUM(A1)"');
    expect(csv).toContain('"\'\t@command"');
    expect(parseInventory(csv).map(({ titleEn, titleJa }) => [titleEn, titleJa])).toEqual([
      ["'  =SUM(A1)", '日本語,"引用"'], ["'\t@command", '説明'],
    ]);
  });
});

it('converts currency units without floating point rounding or silent overflow', () => {
  expect(currencyMinorDigits('JPY')).toBe(0);
  expect(currencyMinorDigits('USD')).toBe(2);
  expect(currencyMinorDigits('KWD')).toBe(3);
  expect(currencyMinorDigits('ZZZ')).toBeUndefined();
  expect(minorUnitAmount('12.03', 2)).toBe(1203);
  expect(minorUnitAmount('2.1', 0)).toBeUndefined();
  expect(minorUnitAmount('21474836.48', 2)).toBeUndefined();
  expect(displayMinorAmount(42, 3)).toBe('0.042');
});
