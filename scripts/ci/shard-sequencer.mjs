// The Vitest sequencer (vitest.config.ts's `sequence.sequencer`): Vitest's own order,
// but its shard step (`--shard=i/n`, which only CI passes) balances the files by their
// past seconds (`shardSpecs` in shards.mjs).
//
// The balancing is loaded by a computed URL, and only for a run with a shard. Vite bundles
// vitest.config.ts and records every file it can trace an import to, `import("./x.mjs")`
// included, and `--changed` reruns every test when one of those files changes. A URL it can't
// trace keeps shards.mjs off that list, so don't import it here any other way, nor
// put more in this file, which stays on it.
import { BaseSequencer } from "vitest/node";

const BALANCER = new URL("./shards.mjs", import.meta.url).href;

export class DurationSequencer extends BaseSequencer {
  /** @param {import("vitest/node").TestSpecification[]} files */
  async shard(files) {
    const { shard } = this.ctx.config;
    if (!shard) return files;
    const balancer = /** @type {typeof import("./shards.mjs")} */ (await import(/* @vite-ignore */ BALANCER));
    return balancer.shardSpecs(files, shard, balancer.readDurations());
  }
}
