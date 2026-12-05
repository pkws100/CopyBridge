const basePath = "/api/v1/sessions";

async function request(path, method, data, token) {
  const headers = {};
  if (data !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(basePath + path, {
    method,
    headers,
    body: JSON.stringify(data),
    cache: "no-store",
    credentials: "omit",
  });
  if (!response.ok) throw Object.assign(new Error(), { status: response.status });
  return response.json();
}

export function openSession(code) {
  return code === undefined
    ? request("", "POST", {})
    : request("/join", "POST", { code });
}

export function sessionRequest(session, path, method = "GET", data) {
  return request(`/${session.id}${path}`, method, data, session.token);
}
