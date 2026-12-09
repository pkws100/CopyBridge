const basePath = "/api/v1/sessions";
const requestTimeout = 6000;
const clockTolerance = 30_000;
const maxClockSampleAge = 60_000;
let clockSample;

export class SessionTransportError extends Error {}

function sampleServerClock(response, started) {
  const received = performance.now();
  const elapsed = received - started;
  const date = Date.parse(response.headers.get("Date") ?? "");
  if (Number.isFinite(date) && elapsed <= requestTimeout) {
    // HTTP dates truncate seconds. The midpoint and uncertainty also allow for network delay.
    clockSample = { date: date + 500, midpoint: started + elapsed / 2, received, uncertainty: elapsed / 2 + 500 };
  }
}

export function hasClockMismatch() {
  const now = performance.now();
  if (!clockSample || now - clockSample.received > maxClockSampleAge) return false;
  const serverTime = clockSample.date + now - clockSample.midpoint;
  return Math.abs(Date.now() - serverTime) >= clockTolerance + clockSample.uncertainty;
}

async function request(path, method, data, token, { timeout, ...options } = {}) {
  const headers = {};
  if (data !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = timeout && options.signal === undefined ? new AbortController() : undefined;
  const init = {
    method,
    headers,
    body: JSON.stringify(data),
    cache: "no-store",
    credentials: "omit",
    ...options,
    signal: controller?.signal ?? options.signal,
  };
  const timer = controller && setTimeout(() => controller.abort(), requestTimeout);
  const started = performance.now();
  try {
    const response = await fetch(basePath + path, init);
    sampleServerClock(response, started);
    if (!response.ok) throw Object.assign(new Error(), { status: response.status });
    return await response.json();
  } catch (error) {
    if (error instanceof TypeError || error?.name === "AbortError" || error?.name === "TimeoutError") {
      throw new SessionTransportError();
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export function openSession(code, publicKey) {
  return code === undefined
    ? request("", "POST", publicKey ? { publicKey } : {})
    : request("/join", "POST", { code });
}

export function joinProtected(id, rendezvous, publicKey) {
  return request("/protected-join", "POST", { id, rendezvous, publicKey }, undefined, { timeout: true });
}

export function sessionRequest(session, path, method = "GET", data, options) {
  return request(`/${session.id}${path}`, method, data, session.token, { timeout: method === "GET", ...options });
}
