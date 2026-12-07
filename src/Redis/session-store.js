import { readFile } from "node:fs/promises";
import { createClient, defineScript, RESP_TYPES } from "@redis/client";

function sessionScript(source) {
  return defineScript({
    SCRIPT: source,
    NUMBER_OF_KEYS: 0,
    parseCommand(parser, args) {
      parser.push(...args);
    },
  });
}

export async function connectSessionStore(url) {
  const [files, sessions] = await Promise.all([
    readFile(new URL("files.lua", import.meta.url), "utf8"),
    readFile(new URL("../session.lua", import.meta.url), "utf8"),
  ]);
  const script = `${files}\n${sessions}`;
  const removalScript = `#!lua flags=allow-oom
if ARGV[1] ~= 'end' and ARGV[1] ~= 'file-cancel' then return {403} end
${script}`;
  const redis = createClient({
    url,
    disableOfflineQueue: true,
    scripts: { session: sessionScript(script), removeSession: sessionScript(removalScript) },
  });
  redis.on("error", () => {});
  redis.connect().catch(() => {});
  const binary = redis.withTypeMapping({ [RESP_TYPES.BLOB_STRING]: Buffer });

  function run(client, args) {
    const [operation] = args;
    return operation === "end" || operation === "file-cancel"
      ? client.removeSession(args) : client.session(args);
  }

  return {
    get isReady() {
      return redis.isReady;
    },
    ping: () => redis.ping(),
    run: args => run(redis, args),
    runFile: ({ op, id, who, ip, fileId = "", size = 0, bytes = "", day = "" }) =>
      run(binary, [op, id, "", who, ip, bytes, "0", day, "", "", fileId, String(size)]),
  };
}
