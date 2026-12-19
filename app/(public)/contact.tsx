import * as Linking from "expo-linking";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BookVisitSheet } from "../../src/components/BookVisitSheet";
import { Button } from "../../src/components/Button";
import { StaffLoginRow } from "../../src/components/StaffLoginRow";
import { useShopProfile } from "../../src/shop/ShopProfileContext";
import { colors, font, radius, spacing } from "../../src/theme";

function Row({ label, children }: { label: string; children: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{children}</Text>
    </View>
  );
}

export default function Contact() {
  const { profile } = useShopProfile();
  const [booking, setBooking] = useState(false);
  const open = (url: string) => Linking.openURL(url).catch(() => undefined);
  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.col}>
          <Text accessibilityRole="header" style={styles.h1}>
            Contact us
          </Text>
          <View style={styles.card}>
            <Row label="Address">{profile.address}</Row>
            <Row label="Hours">{profile.hours}</Row>
            {profile.hasPhone ? <Row label="Phone">{profile.phoneDisplay}</Row> : null}
          </View>
          <View style={styles.actions}>
            {profile.hasPhone ? (
              <Button title="Call" height={52} accessibilityLabel="Call shop" onPress={() => open(`tel:${profile.phone}`)} />
            ) : null}
            {profile.hasWhatsapp ? (
              <Button
                title="WhatsApp"
                variant="secondary"
                height={52}
                accessibilityLabel="WhatsApp shop"
                onPress={() => open(`https://wa.me/${profile.whatsapp}`)}
              />
            ) : null}
            <Button title="Open map" variant="secondary" height={52} accessibilityLabel="Open map" onPress={() => open(profile.mapUrl)} />
            <Button title="Book shop visit" height={52} numberOfLines={1} onPress={() => setBooking(true)} />
          </View>
          <StaffLoginRow />
        </View>
      </ScrollView>
      <BookVisitSheet visible={booking} onClose={() => setBooking(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxl },
  col: { width: "100%", maxWidth: 720, alignSelf: "center" },
  h1: { fontSize: font.xxl, fontWeight: "700", color: colors.ink },
  card: { marginTop: spacing.lg, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.lg, gap: spacing.md },
  row: { gap: spacing.xs },
  label: { fontSize: font.sm, color: colors.muted, fontWeight: "600" },
  value: { fontSize: font.md, color: colors.ink, lineHeight: 22 },
  actions: { marginTop: spacing.lg, gap: spacing.sm },
});
