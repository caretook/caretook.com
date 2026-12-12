import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../../", import.meta.url));

/** Published port entries (the list items under each `ports:` key) of one compose file's text. */
function publishedPorts(text) {
  const ports = [];
  let indent = null;
  for (const line of text.split("\n")) {
    const code = line.replace(/\s+#.*$/, "");
    if (!code.trim()) continue;
    const lead = code.length - code.trimStart().length;
    if (indent !== null) {
      const item = code.trim().match(/^- (.*)$/);
      if (lead > indent && item) {
        ports.push(item[1].replace(/^["']|["']$/g, ""));
        continue;
      }
      indent = null;
    }
    if (/^\s*ports:(\s+!\w+)?\s*$/.test(code)) indent = lead;
  }
  return ports;
}

describe("compose ports", () => {
  const files = readdirSync(root).filter((name) => /^docker-compose.*\.ya?ml$/.test(name));

  it("finds the local, test and shared test compose files", () => {
    expect(files).toEqual(
      expect.arrayContaining(["docker-compose.yml", "docker-compose.test.yml", "docker-compose.shared-test.yml"]),
    );
  });

  it("every published port is bound to 127.0.0.1", () => {
    const open = files.flatMap((file) =>
      publishedPorts(readFileSync(`${root}${file}`, "utf8"))
        .filter((port) => !port.startsWith("127.0.0.1:"))
        .map((port) => `${file}: ${port}`),
    );
    expect(open).toEqual([]);
  });

  it("reads published ports under a ports key, tagged or not", () => {
    const text = 'a:\n  ports: !override\n    - "1:2"\n  volumes:\n    - x\nb:\n  ports:\n    - 127.0.0.1:3:4 # c\n';
    expect(publishedPorts(text)).toEqual(["1:2", "127.0.0.1:3:4"]);
  });
});
