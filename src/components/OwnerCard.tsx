import { Image } from "expo-image";
import * as Linking from "expo-linking";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { resolveMediaUrl } from "../api/client";
import { useShopProfile } from "../shop/ShopProfileContext";
import { colors, font, radius, spacing } from "../theme";
import { Button } from "./Button";

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => Array.from(w)[0]!.toUpperCase())
    .join("");
}

/** Large owner card. Renders nothing when the profile has no owner name, photo or message. */
export function OwnerCard() {
  const { profile } = useShopProfile();
  const { width: winW } = useWindowDimensions();
  const { ownerName: name, ownerRole: role, ownerMessage: message } = profile;
  const photo = resolveMediaUrl(profile.ownerPhotoUrl);
  if (!name && !photo && !message) return null;

  // 4:5 photo: up to 320dp on phones, larger on wide screens.
  const wide = winW >= 700;
  const photoW = wide ? 280 : Math.min(320, Math.max(160, winW - spacing.lg * 4));
  const open = (url: string) => Linking.openURL(url).catch(() => undefined);

  return (
    <View accessibilityLabel="Owner" testID="owner-card" style={[styles.card, wide && styles.cardWide]}>
      {photo ? (
        <Image
          source={{ uri: photo }}
          contentFit="cover"
          transition={150}
          accessibilityLabel={`Photo of ${name || "owner"}`}
          style={[styles.photo, { width: photoW, aspectRatio: 4 / 5 }]}
        />
      ) : (
        <View
          testID="owner-initials"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.photo, styles.initialsBox, { width: photoW, aspectRatio: 4 / 5 }]}
        >
          <Text style={[styles.initials, { fontSize: photoW * 0.4 }]}>{initials(name) || "?"}</Text>
        </View>
      )}
      <View style={[styles.body, wide && styles.bodyWide]}>
        {name ? (
          <Text accessibilityRole="header" style={styles.name}>
            {name}
          </Text>
        ) : null}
        {role ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{role}</Text>
          </View>
        ) : null}
        {message ? <Text style={styles.message}>{message}</Text> : null}
        <View style={[styles.actions, wide && styles.actionsWide]}>
          {profile.hasPhone ? (
            <Button
              title="Call"
              height={52}
              accessibilityLabel={`Call ${name || "owner"}`}
              onPress={() => open(`tel:${profile.phone}`)}
            />
          ) : null}
          {profile.hasWhatsapp ? (
            <Button
              title="WhatsApp"
              variant="secondary"
              height={52}
              accessibilityLabel={`WhatsApp ${name || "owner"}`}
              onPress={() => open(`https://wa.me/${profile.whatsapp}`)}
            />
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.lg,
    gap: spacing.lg,
    alignItems: "center",
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.green50,
  },
  cardWide: { flexDirection: "row", alignItems: "center", gap: spacing.xl, padding: spacing.xl },
  photo: { borderRadius: radius.lg, backgroundColor: colors.surface },
  initialsBox: { alignItems: "center", justifyContent: "center", backgroundColor: colors.green700 },
  initials: { color: colors.white, fontWeight: "700" },
  body: { alignSelf: "stretch", gap: spacing.md },
  bodyWide: { flex: 1, alignSelf: "auto", minWidth: 0 },
  name: { fontSize: font.hero, fontWeight: "700", color: colors.ink },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    backgroundColor: colors.green700,
  },
  badgeText: { color: colors.white, fontSize: font.sm, fontWeight: "600" },
  message: { fontSize: font.lg, lineHeight: 26, color: colors.ink },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
  actionsWide: { flexDirection: "row", flexWrap: "wrap" },
});
