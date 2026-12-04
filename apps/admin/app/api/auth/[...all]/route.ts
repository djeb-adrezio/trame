import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";
import { consoleAccount, logRefusal, REFUS_ACCES } from "@/lib/login";

const handler = toNextJsHandler(auth);

/** Points d'entrée de connexion : seuls les comptes plateforme sont admis dans la console. */
const SIGN_IN_PATHS = ["/api/auth/sign-in/email", "/api/auth/sign-in/email-otp", "/api/auth/email-otp/send-verification-otp", "/api/auth/sign-in/magic-link"];

export const GET = handler.GET;

export async function POST(req: Request) {
  const path = new URL(req.url).pathname;
  if (SIGN_IN_PATHS.includes(path)) {
    const body = (await req.clone().json().catch(() => null)) as { email?: string } | null;
    const email = typeof body?.email === "string" ? body.email : "";
    const { user, role } = email ? await consoleAccount(email) : { user: null, role: null };
    if (!role) {
      await logRefusal(email || "(adresse absente)", user ? "compte sans rôle plateforme" : "compte inconnu");
      return Response.json({ code: "CONSOLE_ACCESS_DENIED", message: REFUS_ACCES }, { status: 403 });
    }
  }
  return handler.POST(req);
}
