import { useRouter } from "expo-router";
import { Bell } from "lucide-react-native";
import { View } from "react-native";
import { useMe } from "@/lib/session";
import { Avatar } from "./Avatar";
import { IconButton } from "./IconButton";
import { PressableScale } from "./Pressable";

/** Cloche (pastille si non lu) + avatar vers le profil, à droite des en-têtes. */
export function HeaderActions({ profile = true }: { profile?: boolean }) {
  const router = useRouter();
  const { me } = useMe();
  const unread = me?.unreadNotifications ?? 0;
  return (
    <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
      <IconButton icon={Bell} label={unread ? `Notifications, ${unread} non lue${unread > 1 ? "s" : ""}` : "Notifications"} pip={unread > 0} onPress={() => router.push("/notifications")} />
      {profile ? (
        <PressableScale accessibilityRole="button" accessibilityLabel="Mon profil" onPress={() => router.push("/profil")} hitSlop={4} scaleTo={0.9}>
          <Avatar initials={me?.user.initials ?? "··"} size={44} />
        </PressableScale>
      ) : null}
    </View>
  );
}
