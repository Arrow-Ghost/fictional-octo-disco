/**
 * Formats numbers as a pgvector literal such as "[0.1,0.2]".
 * The result is passed to the database as a BOUND PARAMETER and cast with ::vector,
 * it is never concatenated into SQL text. Non-finite values are refused here as well.
 */
export function toVectorLiteral(values: readonly number[]): string {
  if (values.length === 0) throw new Error("Embedding must not be empty");
  for (const v of values) {
    if (typeof v !== "number" || !Number.isFinite(v)) throw new Error("Embedding contains a non-finite value");
  }
  return `[${values.join(",")}]`;
}

export function cosineDistance(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (na === 0 || nb === 0) return 1;
  return 1 - dot / (Math.sqrt(na) * Math.sqrt(nb));
}
