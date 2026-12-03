import "server-only";
import { createAuth } from "@trame/auth";

/** Instance Better Auth de la console Super Admin (cookies « trame-console », sessions de 8 h). */
export const auth = createAuth("admin");
