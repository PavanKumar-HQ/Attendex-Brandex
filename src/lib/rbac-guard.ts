import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "./session";

export interface ServerAuthContext {
  authorized: boolean;
  role: string | null;
  userEmail: string | null;
  userName: string | null;
  studentRoll: string | null;
  errorResponse?: NextResponse;
}

/**
 * Validates whether the incoming Next.js API request has an authoritative session
 * belonging to one of the allowed roles.
 */
export function verifyServerRole(
  req: NextRequest,
  allowedRoles: string[]
): ServerAuthContext {
  const signedRole = verifySessionToken(req.cookies.get(SESSION_COOKIE_NAME)?.value);
  const userEmail = req.cookies.get("attendex_user_email")?.value || null;
  const userName = req.cookies.get("attendex_user_name")?.value ? decodeURIComponent(req.cookies.get("attendex_user_name")!.value) : null;
  const studentRoll = req.cookies.get("attendex_student_roll")?.value || null;

  const authHeader = req.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  let bearerRole: string | null = null;
  if (cronSecret && authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token === cronSecret) {
      bearerRole = "SUPER_ADMIN";
    }
  }

  const effectiveRole = (bearerRole || signedRole || "").toUpperCase();
  const normalizedAllowed = allowedRoles.map((r) => r.toUpperCase());

  // Allow SUPER_ADMIN on any administrative / teacher route
  if (effectiveRole === "SUPER_ADMIN" || effectiveRole === "SUPERADMIN") {
    return {
      authorized: true,
      role: "SUPER_ADMIN",
      userEmail,
      userName,
      studentRoll
    };
  }

  if (!effectiveRole) {
    return {
      authorized: false,
      role: null,
      userEmail: null,
      userName: null,
      studentRoll: null,
      errorResponse: NextResponse.json(
        {
          success: false,
          code: "UNAUTHORIZED",
          message: "Authentication required. Please sign in with an authorized institutional identity."
        },
        { status: 401 }
      )
    };
  }

  if (!normalizedAllowed.includes(effectiveRole)) {
    return {
      authorized: false,
      role: effectiveRole,
      userEmail,
      userName,
      studentRoll,
      errorResponse: NextResponse.json(
        {
          success: false,
          code: "FORBIDDEN",
          message: `Access Denied: Action restricted to [${allowedRoles.join(", ")}]. Current role [${effectiveRole}] does not hold requisite permissions.`
        },
        { status: 403 }
      )
    };
  }

  return {
    authorized: true,
    role: effectiveRole,
    userEmail,
    userName,
    studentRoll
  };
}
