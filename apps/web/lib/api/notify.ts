import "server-only";
import { db, inArray, notification, pushToken } from "@trame/db";

type NotificationInput = { userId: string | null | undefined; kind?: "info" | "alerte" | "boost" | "succes"; title: string; body?: string; href?: string };

const EXPO_TOKEN = /^Expo(nent)?PushToken\[[^\]]+\]$/;

/** L'envoi réel vers le service de notifications d'Expo n'est actif qu'en production (ou avec EXPO_PUSH=1). */
function pushEnabled() {
  return process.env.NODE_ENV === "production" || process.env.EXPO_PUSH === "1";
}

async function sendPush(rows: { userId: string; title: string; body: string | null }[]) {
  if (!pushEnabled() || !rows.length) return;
  const tokens = await db
    .select({ userId: pushToken.userId, token: pushToken.token })
    .from(pushToken)
    .where(inArray(pushToken.userId, [...new Set(rows.map((r) => r.userId))]));
  const messages = rows.flatMap((r) =>
    tokens
      .filter((t) => t.userId === r.userId && EXPO_TOKEN.test(t.token))
      .map((t) => ({ to: t.token, title: r.title, body: r.body ?? undefined, sound: "default" })),
  );
  for (let i = 0; i < messages.length; i += 100) {
    await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(messages.slice(i, i + 100)),
    }).catch((e) => console.warn("[push] envoi impossible", (e as Error).message));
  }
}

/** Crée des notifications dans l'espace (les destinataires sans compte sont ignorés) et les pousse sur mobile. */
export async function notify(orgId: string, items: NotificationInput[]) {
  const rows = items
    .filter((i): i is NotificationInput & { userId: string } => !!i.userId)
    .map((i) => ({ organizationId: orgId, userId: i.userId, kind: i.kind ?? "info", title: i.title, body: i.body ?? null, href: i.href ?? null }));
  if (!rows.length) return 0;
  await db.insert(notification).values(rows);
  void sendPush(rows).catch(() => undefined);
  return rows.length;
}
