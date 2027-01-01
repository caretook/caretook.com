// SQLite's WebAssembly, compiled once per page. Every test opens a database of its own, and wa-sqlite fetches
// and compiles its megabyte anew for each: the compile, and queries run in code the browser hasn't optimised
// yet, were a good part of the component tests' time. Here a file's first database compiles it and the rest
// take that module: each still gets an instance of its own, with its own memory, so nothing carries over.

const instantiateStreaming = WebAssembly.instantiateStreaming.bind(WebAssembly);

/** By URL. A compile that failed is not kept: the next database tries again. */
const modules = new Map<string, Promise<WebAssembly.Module>>();

WebAssembly.instantiateStreaming = async (source, imports) => {
  const response = await source;
  // A response made up in a test has no address to know it by.
  if (!response.ok || !response.url) return instantiateStreaming(response, imports);
  let compiled = modules.get(response.url);
  if (compiled) void response.body?.cancel();
  else {
    compiled = WebAssembly.compileStreaming(response);
    compiled.catch(() => modules.delete(response.url));
    modules.set(response.url, compiled);
  }
  const module = await compiled;
  return { module, instance: await WebAssembly.instantiate(module, imports) };
};
