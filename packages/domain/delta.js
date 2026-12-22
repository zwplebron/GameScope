// @ts-check
/** @param {number|null} high @param {number} value */
export function delta(high, value) {
  if (!Number.isSafeInteger(value) || value < 0)
    throw Error("invalid duration");
  return {
    high: Math.max(high ?? 0, value),
    added: high === null ? 0 : Math.max(0, value - high),
    review: high !== null && value < high,
  };
}
