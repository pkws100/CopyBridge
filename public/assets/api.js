const basePath = "/api/v1/sessions";

async function request(path, method, data, token, options) {
  const headers = {};
  if (data !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(basePath + path, {
    method,
    headers,
    body: JSON.stringify(data),
    cache: "no-store",
    credentials: "omit",
    ...options,
  });
  if (!response.ok) throw Object.assign(new Error(), { status: response.status });
  return response.json();
}

export function openSession(code, publicKey) {
  return code === undefined
    ? request("", "POST", publicKey ? { publicKey } : {})
    : request("/join", "POST", { code });
}

export function joinProtected(id, rendezvous, publicKey) {
  return request("/protected-join", "POST", { id, rendezvous, publicKey }, undefined, {
    signal: AbortSignal.timeout(6000),
  });
}

export function sessionRequest(session, path, method = "GET", data, options) {
  return request(`/${session.id}${path}`, method, data, session.token, options);
}
