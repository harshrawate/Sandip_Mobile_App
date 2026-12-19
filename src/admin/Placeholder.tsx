import { StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { EmptyState } from "../components/EmptyState";
import { colors, font, spacing } from "../theme";

/** Stand-in body for admin screens that later tasks fill in. */
export function AdminPlaceholder({ title }: { title: string }) {
  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <EmptyState title="Coming soon" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg, padding: spacing.lg },
  title: { fontSize: font.xl, fontWeight: "700", color: colors.green700 },
});
