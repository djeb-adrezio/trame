import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

export function proxy(req: NextRequest) {
  const cookie = getSessionCookie(req, { cookiePrefix: "trame-console" });
  if (!cookie) return NextResponse.redirect(new URL("/connexion", req.url));
  return NextResponse.next();
}

export const config = { matcher: ["/((?!connexion|api/auth|_next|favicon|icon|.*\\..*).*)"] };
