/**
 * How an amount in rupees reads, everywhere MaxOff shows one: a member's own expense claims and
 * the Owner's revenue (v2.1). In core so `modules/revenue` doesn't import from `modules/expenses`
 * (modules are isolated); it formats a number and knows nothing about who may see it.
 */

const RUPEES = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const RUPEES_PAISE = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "₹1,200", "₹42.50": whole rupees stay whole, paise always show two digits. */
export function formatRupees(amount: number): string {
  return Number.isInteger(amount) ? RUPEES.format(amount) : RUPEES_PAISE.format(amount);
}

/**
 * A short amount for a tight space, such as inside a ring (v3.4 part 2): "₹850", "₹42k",
 * "₹3.1 L", "₹1.2 Cr", `digits` decimals at most (one by default; Revenue's month rows use two,
 * "₹6.55 L", as the locked design) and never a trailing zero. Lakh and crore, as the team counts.
 */
export function formatRupeesShort(amount: number, digits = 1): string {
  const sign = amount < 0 ? "−" : "";
  const value = Math.abs(amount);
  const scale = 10 ** digits;
  const one = (n: number) => (Math.round(n * scale) / scale).toString();
  if (value < 1_000) return `${sign}₹${Math.round(value)}`;
  if (value < 1_00_000) return `${sign}₹${one(value / 1_000)}k`;
  if (value < 1_00_00_000) return `${sign}₹${one(value / 1_00_000)} L`;
  return `${sign}₹${one(value / 1_00_00_000)} Cr`;
}
