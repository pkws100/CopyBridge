const basePath = "/api/v1/sessions";
const requestTimeout = 6000;

export class SessionTransportError extends Error {}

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
  try {
    const response = await fetch(basePath + path, init);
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
