import assert from "node:assert/strict";
import test from "node:test";
import { getDashboardPath, getRouteAccess } from "../../src/auth/access.js";

test("protected route decisions honor restored sessions and roles", () => {
  assert.equal(getRouteAccess("loading", null, ["student"]), "loading");
  assert.equal(getRouteAccess("anonymous", null, ["student"]), "anonymous");
  assert.equal(
    getRouteAccess("authenticated", { role: "student" }, ["admin"]),
    "forbidden",
  );
  assert.equal(
    getRouteAccess("authenticated", { role: "admin" }, ["admin"]),
    "allowed",
  );
  assert.equal(
    getRouteAccess("authenticated", { role: "student" }, ["student"]),
    "allowed",
  );
});

test("navigation resolves to the current user's role-specific dashboard", () => {
  assert.equal(getDashboardPath({ role: "admin" }), "/admin");
  assert.equal(getDashboardPath({ role: "student" }), "/dashboard");
});
