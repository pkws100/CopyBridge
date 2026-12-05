function byteRange(header, length) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header ?? "");
  if (!match) return;
  const [, first, last] = match;
  if (!first && !last) return;

  if (!first) return [Math.max(0, length - Number(last)), length - 1];

  const start = Number(first);
  const end = last ? Number(last) : length - 1;
  if (last && end < start) return;
  return [start, Math.min(end, length - 1)];
}

export function serveVideo(req, res, bytes) {
  const length = bytes.length;
  res.setHeader("Content-Type", "video/mp4");
  res.setHeader("Accept-Ranges", "bytes");

  // The static asset has no validator to satisfy an If-Range condition.
  const range = req.method === "GET" && !req.headers["if-range"] && byteRange(req.headers.range, length);
  if (!range) {
    res.writeHead(200, { "Content-Length": length });
    return res.end(req.method === "HEAD" ? undefined : bytes);
  }

  const [start, end] = range;
  if (start > end) {
    res.writeHead(416, { "Content-Range": `bytes */${length}`, "Content-Length": 0 });
    return res.end();
  }

  res.writeHead(206, {
    "Content-Length": end - start + 1,
    "Content-Range": `bytes ${start}-${end}/${length}`,
  });
  return res.end(bytes.subarray(start, end + 1));
}
