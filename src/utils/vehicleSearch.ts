export function validateVehicleSearch(search: Record<string, unknown>): { category?: string } {
  const category = Array.isArray(search.category) ? search.category[0] : search.category;
  return { category: typeof category === 'string' ? category : undefined };
}
