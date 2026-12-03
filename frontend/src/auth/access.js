export function getRouteAccess(status, user, roles) {
  if (status === "loading") return "loading";
  if (status === "error") return "error";
  if (status !== "authenticated") return "anonymous";
  if (roles && !roles.includes(user?.role)) return "forbidden";
  return "allowed";
}

export function getDashboardPath(user) {
  return user?.role === "admin" ? "/admin" : "/dashboard";
}
