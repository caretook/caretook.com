/** True when a failed call never reached the server: fetch rejects with a `TypeError` then (no connection). */
export const isNetworkError = (e: unknown): boolean => e instanceof TypeError;
