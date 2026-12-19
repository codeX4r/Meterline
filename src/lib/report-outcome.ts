export function reportOutcome(monthlySavings: number) {
  if (monthlySavings > 1_000) return "meterline";
  if (monthlySavings < 50) return "price-drop";
  return "standard";
}
