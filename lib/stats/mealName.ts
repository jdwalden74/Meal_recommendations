/** A meal name for matching the same meal across records: case and spacing ignored. */
export function mealNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}
