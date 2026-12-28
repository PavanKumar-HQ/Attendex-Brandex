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

test("SECURITY: Unauthenticated requests to protected mutation and audit routes must return 401", async () => {
  const { POST: marksPOST } = await import("@/app/api/marks/route");
  const { POST: proctorDecidePOST } = await import("@/app/api/proctor/decide/route");
  const { GET: studentsGET, POST: studentsPOST } = await import("@/app/api/students/route");
  const { POST: classesPOST } = await import("@/app/api/classes/route");
  const { POST: claimPOST } = await import("@/app/api/classes/claim/route");
  const { POST: subjectsPOST, PUT: subjectsPUT } = await import("@/app/api/subjects/route");
  const { POST: sportsPOST } = await import("@/app/api/sports/route");
  const { GET: auditGET } = await import("@/app/api/audit/route");
  const { POST: updateContactPOST } = await import("@/app/api/student/update-contact/route");

  const checks = [
    marksPOST(new NextRequest("http://localhost:3000/api/marks", { method: "POST", body: JSON.stringify({ records: [] }) })),
    proctorDecidePOST(new NextRequest("http://localhost:3000/api/proctor/decide", { method: "POST", body: JSON.stringify({ requestId: "1", action: "SCHEDULED" }) })),
    studentsGET(new NextRequest("http://localhost:3000/api/students")),
    studentsPOST(new NextRequest("http://localhost:3000/api/students", { method: "POST", body: JSON.stringify({ name: "X", roll: "X1" }) })),
    classesPOST(new NextRequest("http://localhost:3000/api/classes", { method: "POST", body: JSON.stringify({ name: "C1" }) })),
    claimPOST(new NextRequest("http://localhost:3000/api/classes/claim", { method: "POST", body: JSON.stringify({ class_id: "c1", subject_id: "s1" }) })),
    subjectsPOST(new NextRequest("http://localhost:3000/api/subjects", { method: "POST", body: JSON.stringify({ code: "CS1", name: "S1" }) })),
    subjectsPUT(new NextRequest("http://localhost:3000/api/subjects", { method: "PUT", body: JSON.stringify({ id: "s1" }) })),
    sportsPOST(new NextRequest("http://localhost:3000/api/sports", { method: "POST", body: JSON.stringify({ event_name: "Run" }) })),
    auditGET(new NextRequest("http://localhost:3000/api/audit")),
    updateContactPOST(new NextRequest("http://localhost:3000/api/student/update-contact", { method: "POST", body: JSON.stringify({ phone: "9876543210" }) })),
  ];

  const responses = await Promise.all(checks);
  for (const res of responses) {
    assert.equal(res.status, 401, `Expected 401 Unauthorized for ${res.url || "route"}, got ${res.status}`);
  }
});

test("SECURITY: STUDENT session must receive 403 Forbidden on faculty/admin mutation routes", async () => {
  const { SESSION_COOKIE_NAME, signSessionToken } = await import("@/lib/session");
  const studentCookie = `${SESSION_COOKIE_NAME}=${signSessionToken("STUDENT")}`;

  const { POST: marksPOST } = await import("@/app/api/marks/route");
  const { POST: proctorDecidePOST } = await import("@/app/api/proctor/decide/route");
  const { POST: studentsPOST } = await import("@/app/api/students/route");
  const { POST: claimPOST } = await import("@/app/api/classes/claim/route");
  const { POST: subjectsPOST } = await import("@/app/api/subjects/route");
  const { POST: sportsPOST } = await import("@/app/api/sports/route");

  const reqs = [
    marksPOST(new NextRequest("http://localhost:3000/api/marks", { method: "POST", headers: { Cookie: studentCookie }, body: JSON.stringify({ records: [] }) })),
    proctorDecidePOST(new NextRequest("http://localhost:3000/api/proctor/decide", { method: "POST", headers: { Cookie: studentCookie }, body: JSON.stringify({ requestId: "1", action: "SCHEDULED" }) })),
    studentsPOST(new NextRequest("http://localhost:3000/api/students", { method: "POST", headers: { Cookie: studentCookie }, body: JSON.stringify({ name: "X", roll: "X1" }) })),
    claimPOST(new NextRequest("http://localhost:3000/api/classes/claim", { method: "POST", headers: { Cookie: studentCookie }, body: JSON.stringify({ class_id: "c1", subject_id: "s1" }) })),
    subjectsPOST(new NextRequest("http://localhost:3000/api/subjects", { method: "POST", headers: { Cookie: studentCookie }, body: JSON.stringify({ code: "CS1", name: "S1" }) })),
    sportsPOST(new NextRequest("http://localhost:3000/api/sports", { method: "POST", headers: { Cookie: studentCookie }, body: JSON.stringify({ event_name: "Run" }) })),
  ];

  const responses = await Promise.all(reqs);
  for (const res of responses) {
    assert.equal(res.status, 403, `Expected 403 Forbidden for STUDENT, got ${res.status}`);
  }
});

test("DB INTEGRITY: Pipeline sync routes must not trigger FK (23503) or duplicate key (23505) warnings", async () => {
  const { SESSION_COOKIE_NAME, signSessionToken } = await import("@/lib/session");
  const teacherCookie = `${SESSION_COOKIE_NAME}=${signSessionToken("TEACHER")}`;
  const { POST: attPOST } = await import("@/app/api/attendance/submit/route");
  const { POST: marksPOST } = await import("@/app/api/marks/submit/route");
  const { POST: leavePOST } = await import("@/app/api/leave/submit/route");
  const { POST: gpPOST } = await import("@/app/api/gatepass/submit/route");

  const warnings: string[] = [];
  const origWarn = console.warn;
  console.warn = (...args: unknown[]) => {
    warnings.push(args.map(String).join(" "));
  };

  try {
    await attPOST(new NextRequest("http://localhost:3000/api/attendance/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: teacherCookie },
      body: JSON.stringify({
        classId: "40000000-0000-0000-0000-000000000001",
        subjectId: "50000000-0000-0000-0000-000000000001",
        date: "2026-12-28",
        period: 1,
        records: [
          { studentId: "00000000-0000-0000-0000-000000000030", status: "PRESENT" },
          { studentId: "00000000-0000-0000-0000-000000000031", status: "ABSENT" }
        ]
      })
    }));

    await marksPOST(new NextRequest("http://localhost:3000/api/marks/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: teacherCookie },
      body: JSON.stringify({
        classId: "40000000-0000-0000-0000-000000000001",
        subjectId: "50000000-0000-0000-0000-000000000001",
        assessmentName: "CIA-1",
        records: [{ studentId: "00000000-0000-0000-0000-000000000030", marksObtained: 35 }]
      })
    }));

    await leavePOST(new NextRequest("http://localhost:3000/api/leave/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentName: "Test Student",
        rollNumber: "NONEXISTENT-999",
        className: "CS-A",
        leaveType: "MEDICAL",
        startDate: "2026-12-29",
        endDate: "2026-12-30",
        reason: "Medical checkup appointment"
      })
    }));

    await gpPOST(new NextRequest("http://localhost:3000/api/gatepass/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentName: "Test Student",
        rollNumber: "NONEXISTENT-999",
        exitTime: "10:00",
        expectedReturn: "14:00",
        destination: "City Hospital",
        reason: "Routine medical checkup",
        emergencyContact: "+91 98450 00000"
      })
    }));
  } finally {
    console.warn = origWarn;
  }

  const fkOrDupWarnings = warnings.filter(w =>
    w.includes("violates foreign key constraint") || w.includes("violates unique constraint")
  );
  assert.deepEqual(fkOrDupWarnings, [], `Unexpected Postgres constraint warnings: ${fkOrDupWarnings.join(" | ")}`);
});
