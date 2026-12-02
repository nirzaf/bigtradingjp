import type { Bilingual } from '../db/schema';

export const businessDefaults: Record<string, Bilingual> = {
  name: { en: 'BIG TRADING CO., LTD.', ja: '株式会社ビッグトレーディング' },
  address: { en: '〒498-0801, 553 Karoto, Kisosaki-cho, Kuwana-gun, Mie Prefecture, Japan', ja: '〒498-0801 三重県桑名郡木曽岬町加路戸553' },
  phone: { en: '+81 80-4213-9008' },
  email: { en: 'bigtradingjp@gmail.com' },
  whatsapp: { en: '+818042139008' },
  instagram: { en: 'https://www.instagram.com/bigjapan_jdm/' },
  hours: { en: 'Monday - Friday: 9:00 AM - 6:00 PM (JST)\nSaturday: 10:00 AM - 4:00 PM (JST)\nSunday: Closed',
    ja: '月曜日〜金曜日：午前9時〜午後6時（日本時間）\n土曜日：午前10時〜午後4時（日本時間）\n日曜日：休業' },
  logo: { en: '/images/logo.png' },
  favicon: { en: '/images/logo.png' },
  seoTitle: { en: 'BIG TRADING - Exporter of Motor Vehicles, Spare Parts and Machinery' },
  seoDescription: { en: 'Leading exporter of high-quality Japanese vehicles, construction machinery, and spare parts. Specialized in Mitsubishi, Toyota, Komatsu, and Caterpillar.' },
};
export const editableContent = (key: string) => /^(business\.|about\.|feature\.|cta\.|legal\.|company\.)/.test(key) ||
  ['footer.companyDescription', 'contact.title', 'contact.subtitle'].includes(key);

const standardCurrencies = (Intl as typeof Intl & { supportedValuesOf?: (key: 'currency') => string[] }).supportedValuesOf?.('currency');
const commonCurrencies = ['JPY', 'USD', 'EUR', 'GBP', 'AUD', 'CAD', 'CHF'];

export function currencyMinorDigits(code: string) {
  if (!(standardCurrencies ?? commonCurrencies).includes(code)) return undefined;
  return new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits;
}

export function minorUnitAmount(text: string, digits: number) {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text.trim());
  if (!match || (match[2]?.length ?? 0) > digits) return undefined;
  const amount = BigInt(match[1] + (match[2] ?? '').padEnd(digits, '0'));
  return amount <= 2147483647n ? Number(amount) : undefined;
}

export function displayMinorAmount(amount: number | null, digits?: number) {
  if (amount === null) return '';
  if (!digits) return String(amount);
  const value = String(amount).padStart(digits + 1, '0');
  return value.slice(0, -digits) + '.' + value.slice(-digits);
}
