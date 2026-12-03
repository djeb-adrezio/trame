import "server-only";
import { createAuth } from "@trame/auth";

/** Instance Better Auth de l'app web (centres, portails, desktop, mobile). */
export const auth = createAuth("web");
