import { StyleSheet, Text, View } from "react-native";
import { colors, font, spacing } from "../theme";

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{title}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", padding: spacing.xxl, gap: spacing.sm },
  title: { fontSize: font.lg, fontWeight: "600", color: colors.ink, textAlign: "center" },
  hint: { fontSize: font.sm, color: colors.muted, textAlign: "center" },
});
