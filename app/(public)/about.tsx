import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { OwnerCard } from "../../src/components/OwnerCard";
import { StaffLoginRow } from "../../src/components/StaffLoginRow";
import { useShopProfile } from "../../src/shop/ShopProfileContext";
import { colors, font, spacing } from "../../src/theme";

export default function About() {
  const { profile } = useShopProfile();
  const hasOwner = !!(profile.ownerName || profile.ownerPhotoUrl || profile.ownerMessage);
  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.col}>
          <Text accessibilityRole="header" style={styles.h1}>{`About ${profile.name}`}</Text>
          {profile.tagline ? <Text style={styles.tagline}>{profile.tagline}</Text> : null}
          <Text style={styles.body}>{profile.aboutText}</Text>
          {hasOwner ? (
            <View style={styles.owner}>
              <Text accessibilityRole="header" style={styles.h2}>
                Meet the Owner
              </Text>
              <OwnerCard />
            </View>
          ) : null}
          <StaffLoginRow />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxl },
  col: { width: "100%", maxWidth: 720, alignSelf: "center" },
  h1: { fontSize: font.xxl, fontWeight: "700", color: colors.ink },
  tagline: { marginTop: spacing.xs, fontSize: font.md, color: colors.muted },
  body: { marginTop: spacing.md, fontSize: font.md, lineHeight: 24, color: colors.ink },
  owner: { marginTop: spacing.xl, gap: spacing.md },
  h2: { fontSize: font.xl, fontWeight: "700", color: colors.ink },
});
