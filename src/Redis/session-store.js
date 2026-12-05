import { readFile } from "node:fs/promises";
import { createClient } from "@redis/client";

export async function connectSessionStore(url) {
  const redis = createClient({ url, disableOfflineQueue: true });
  redis.on("error", () => {});
  redis.connect().catch(() => {});
  const script = await readFile(new URL("../session.lua", import.meta.url), "utf8");

  return {
    get isReady() {
      return redis.isReady;
    },
    ping: () => redis.ping(),
    run: (args) => redis.eval(script, { keys: [], arguments: args }),
  };
}
