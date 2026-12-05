import { readFile } from "node:fs/promises";
import { createClient } from "@redis/client";

export async function connectSessionStore(url) {
  const redis = createClient({ url, disableOfflineQueue: true });
  redis.on("error", () => {});
  redis.connect().catch(() => {});
  const script = await readFile(new URL("../session.lua", import.meta.url), "utf8");
  const removalScript = `#!lua flags=allow-oom\nif ARGV[1] ~= 'end' then return {403} end\n${script}`;

  return {
    get isReady() {
      return redis.isReady;
    },
    ping: () => redis.ping(),
    run: (args) => redis.eval(args[0] === "end" ? removalScript : script, {
      keys: [], arguments: args,
    }),
  };
}
