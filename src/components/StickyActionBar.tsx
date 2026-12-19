import * as Linking from "expo-linking";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useShopProfile } from "../shop/ShopProfileContext";
import { colors, spacing } from "../theme";
import { Button } from "./Button";

/** Bottom bar in normal layout flow (below the scroll area), so it never covers content. */
export function StickyActionBar({ onBook }: { onBook: () => void }) {
  const insets = useSafeAreaInsets();
  const { profile } = useShopProfile();
  const open = (url: string) => Linking.openURL(url).catch(() => undefined);
  return (
    <View style={[styles.bar, { paddingBottom: spacing.sm + insets.bottom }]}>
      <View style={styles.main}>
        <Button title="Book shop visit" onPress={onBook} numberOfLines={1} />
      </View>
      {profile.hasPhone ? (
        <View style={styles.side}>
          <Button title="Call" variant="secondary" onPress={() => open(`tel:${profile.phone}`)} />
        </View>
      ) : null}
      {profile.hasWhatsapp ? (
        <View style={styles.side}>
          <Button title="WhatsApp" variant="secondary" onPress={() => open(`https://wa.me/${profile.whatsapp}`)} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.bg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  main: { flex: 3 },
  side: { flex: 1 },
});
