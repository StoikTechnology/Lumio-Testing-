/** Format a financial amount using accounting notation for negatives. */
export const fmt = (n: number) => {
  const amount = "$" + Math.abs(Math.round(n)).toLocaleString();
  return n < 0 ? `(${amount})` : amount;
};
