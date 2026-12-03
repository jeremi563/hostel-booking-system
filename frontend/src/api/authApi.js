import { requestJson } from "./apiClient.js";

export async function getCurrentUser({ signal } = {}) {
  const payload = await requestJson("/auth/me", { signal });
  return payload?.data;
}

export async function registerAccount(values) {
  const payload = await requestJson("/auth/register", {
    method: "POST",
    body: values,
  });
  return payload?.data;
}

export async function loginAccount(values) {
  const payload = await requestJson("/auth/login", {
    method: "POST",
    body: values,
  });
  return payload?.data;
}

export function logoutAccount() {
  return requestJson("/auth/logout", { method: "POST" });
}
