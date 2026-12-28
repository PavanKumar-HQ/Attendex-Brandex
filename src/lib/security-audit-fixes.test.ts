import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

test("SECURITY: Unsigned attendex_demo_session=SUPER_ADMIN cookie must be rejected", async () => {
  const { verifyServerRole } = await import("@/lib/rbac-guard");
  const req = new NextRequest("http://localhost:3000/api/promotion", {
    method: "POST",
    headers: {
      Cookie: "attendex_demo_session=SUPER_ADMIN",
    },
  });

  const auth = verifyServerRole(req, ["ADMIN", "SUPER_ADMIN"]);
  assert.equal(auth.authorized, false, "Unsigned demo cookie must not grant SUPER_ADMIN");
  assert.equal(auth.errorResponse?.status, 401);
});

test("SECURITY: Hardcoded fallback Bearer token must not grant SUPER_ADMIN when CRON_SECRET is unset", async () => {
  const prev = process.env.CRON_SECRET;
  delete process.env.CRON_SECRET;
  try {
    const { verifyServerRole } = await import("@/lib/rbac-guard");
    const req = new NextRequest("http://localhost:3000/api/admin/bulk-seed", {
      method: "POST",
      headers: {
        Authorization: "Bearer attendex_super_secret_cron_token_2026",
      },
    });

    const auth = verifyServerRole(req, ["ADMIN", "SUPER_ADMIN"]);
    assert.equal(auth.authorized, false, "Hardcoded fallback secret must be rejected");
  } finally {
    if (prev !== undefined) process.env.CRON_SECRET = prev;
  }
});

test("SECURITY: Cron clear-audit-logs must reject hardcoded default token when CRON_SECRET is unset", async () => {
  const prev = process.env.CRON_SECRET;
  delete process.env.CRON_SECRET;
  try {
    const { GET } = await import("@/app/api/cron/clear-audit-logs/route");
    const req = new NextRequest("http://localhost:3000/api/cron/clear-audit-logs", {
      headers: {
        Authorization: "Bearer attendex_cron_secure_token_default",
      },
    });
    const res = await GET(req);
    assert.equal(res.status, 401, "Hardcoded default cron token must be rejected");
  } finally {
    if (prev !== undefined) process.env.CRON_SECRET = prev;
  }
});

test("SECURITY: Staff account recovery must reject mismatched registered_contact", async () => {
  const { POST } = await import("@/app/api/auth/recover/route");
  const req = new NextRequest("http://localhost:3000/api/auth/recover", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      role: "STAFF",
      identifier: "faculty.cs@attendex.institution.edu",
      registered_contact: "attacker@evil.com",
    }),
  });

  const res = await POST(req);
  assert.ok(res.status === 403 || res.status === 404, `Expected 403 or 404, got ${res.status}`);
  const json = await res.json();
  assert.equal(json.success, false);
  assert.equal(json.pin, undefined, "Must never return PIN on failed or unauthorized recovery");
});

test("SECURITY: Account recovery must not leak PIN in response outside test mode", async () => {
  const env = process.env as Record<string, string | undefined>;
  const prev = env.NODE_ENV;
  env.NODE_ENV = "production";
  try {
    const { POST } = await import("@/app/api/auth/recover/route");
    const req = new NextRequest("http://localhost:3000/api/auth/recover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        role: "STUDENT",
        identifier: "CS-11",
        registered_contact: "aarav.sharma@attendex.edu",
      }),
    });

    const res = await POST(req);
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.pin, undefined, "Production response must not expose recovery PIN");
  } finally {
    env.NODE_ENV = prev;
  }
});
