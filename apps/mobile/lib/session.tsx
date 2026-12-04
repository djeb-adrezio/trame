/**
 * Session mobile : session Better Auth + profil `/api/v1/me` (espace actif, rôle).
 */
import type { MeResponse, MobileArea } from "@api/types";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, ApiError, clearCache, invalidate } from "./api";
import { authClient, useSession } from "./auth";
import { clearQueue } from "./offline";
import { unregisterPush } from "./push";

type Ctx = {
  /** Session Better Auth chargée (connecté ou non). */
  ready: boolean;
  signedIn: boolean;
  me: MeResponse | null;
  meError: ApiError | null;
  loadingMe: boolean;
  refreshMe: () => Promise<MeResponse | null>;
  switchSpace: (organizationId: string) => Promise<MeResponse | null>;
  logout: () => Promise<void>;
};

const ME_KEY = "trame.cache./me";
/** Dernier compte utilisé sur l'appareil (carte « Bon retour » de l'écran de connexion). */
export const LAST_ACCOUNT_KEY = "trame.lastAccount";
export type LastAccount = { email: string; name: string; initials: string; org: string; role: string };

const SessionContext = createContext<Ctx | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const session = useSession();
  const signedIn = !!session.data?.user;
  const [me, setMe] = useState<MeResponse | null>(null);
  const [meError, setMeError] = useState<ApiError | null>(null);
  const [loadingMe, setLoadingMe] = useState(false);

  const refreshMe = useCallback(async () => {
    setLoadingMe(true);
    try {
      const res = await api<MeResponse>("/me");
      setMe(res);
      setMeError(null);
      void AsyncStorage.setItem(ME_KEY, JSON.stringify({ data: res, at: Date.now() })).catch(() => undefined);
      void AsyncStorage.setItem(LAST_ACCOUNT_KEY, JSON.stringify({ email: res.user.email, name: res.user.name, initials: res.user.initials, org: res.org.name, role: res.roleLabel })).catch(() => undefined);
      return res;
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(500, "Erreur inattendue.");
      // Hors ligne : on reprend le dernier profil connu (l'app reste consultable).
      if (err.offline) {
        const raw = await AsyncStorage.getItem(ME_KEY).catch(() => null);
        if (raw) {
          const cached = (JSON.parse(raw) as { data: MeResponse }).data;
          setMe(cached);
          setMeError(null);
          return cached;
        }
      }
      setMeError(err);
      return null;
    } finally {
      setLoadingMe(false);
    }
  }, []);

  useEffect(() => {
    if (signedIn) void refreshMe();
    else {
      setMe(null);
      setMeError(null);
    }
  }, [signedIn, session.data?.user?.id, refreshMe]);

  const switchSpace = useCallback(
    async (organizationId: string) => {
      const res = await authClient.organization.setActive({ organizationId });
      if (res.error) throw new ApiError(res.error.status ?? 400, res.error.message ?? "Impossible de changer d'espace.");
      await clearCache();
      invalidate("/");
      return refreshMe();
    },
    [refreshMe],
  );

  const logout = useCallback(async () => {
    await unregisterPush().catch(() => undefined);
    await authClient.signOut().catch(() => undefined);
    await clearCache();
    await clearQueue();
    setMe(null);
  }, []);

  const value = useMemo<Ctx>(
    () => ({ ready: !session.isPending, signedIn, me, meError, loadingMe, refreshMe, switchSpace, logout }),
    [session.isPending, signedIn, me, meError, loadingMe, refreshMe, switchSpace, logout],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useMe() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useMe doit être utilisé dans <SessionProvider>.");
  return ctx;
}

/** Écran d'accueil selon le rôle. */
export function homeFor(area: MobileArea | undefined | null): string {
  switch (area) {
    case "formateur":
      return "/formateur";
    case "tuteur":
      return "/tuteur";
    case "direction":
      return "/direction";
    default:
      return "/accueil";
  }
}
