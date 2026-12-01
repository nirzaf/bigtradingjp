export function validateVehicleSearch(search: Record<string, unknown>): { category?: string; page?: number } {
  const category = Array.isArray(search.category) ? search.category[0] : search.category;
  const page = Number(search.page ?? 1);
  return {
    category: typeof category === 'string' && category.length <= 100 ? category : undefined,
    page: Number.isSafeInteger(page) && page > 1 && page <= 1000 ? page : undefined,
  };
}
