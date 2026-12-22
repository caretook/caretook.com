/**
 * `search` with `key` set to `value` (null or empty: dropped), the rest kept in order; `""` when nothing is left,
 * else `?…`. For a list's links that change one choice in its URL and keep the others.
 */
export const withParam = (search: string, key: string, value: string | null): string => {
  const params = new URLSearchParams(search);
  if (value) params.set(key, value);
  else params.delete(key);
  const rest = params.toString();
  return rest ? `?${rest}` : "";
};
