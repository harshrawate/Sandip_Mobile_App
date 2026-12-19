import * as Linking from "expo-linking";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useShopProfile } from "../shop/ShopProfileContext";
import { colors, spacing } from "../theme";
import { Button } from "./Button";

/** Bottom bar in normal layout flow (below the scroll area), so it never covers content. */
export function StickyActionBar({ onBook }: { onBook: () => void }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // Narrow phones: Book on its own row, Call/WhatsApp share the row below, so no label is clipped.
  const narrow = width < 420;
  const { profile } = useShopProfile();
  const open = (url: string) => Linking.openURL(url).catch(() => undefined);
  return (
    <View testID="action-bar" style={[styles.bar, narrow && styles.wrap, { paddingBottom: spacing.sm + insets.bottom }]}>
      <View style={narrow ? styles.mainNarrow : styles.main}>
        <Button title="Book shop visit" onPress={onBook} numberOfLines={1} />
      </View>
      {profile.hasPhone ? (
        <View style={styles.side}>
          <Button title="Call" variant="secondary" compact numberOfLines={1} onPress={() => open(`tel:${profile.phone}`)} />
        </View>
      ) : null}
      {profile.hasWhatsapp ? (
        <View style={styles.side}>
          <Button title="WhatsApp" variant="secondary" compact numberOfLines={1} onPress={() => open(`https://wa.me/${profile.whatsapp}`)} />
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
  wrap: { flexWrap: "wrap" },
  main: { flex: 3, minWidth: 0 },
  mainNarrow: { width: "100%" },
  side: { flex: 1, minWidth: 0 },
});
