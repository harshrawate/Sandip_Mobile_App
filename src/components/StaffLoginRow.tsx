import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text } from "react-native";
import { colors, font, radius, spacing } from "../theme";

/** Quiet row at the bottom of About and Contact that leads staff to the admin login. */
export function StaffLoginRow() {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel="Staff login"
      onPress={() => router.push("/admin/login")}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Text style={styles.text}>Staff login</Text>
      <Text style={styles.chev}>{"›"}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 52,
    marginTop: spacing.xl,
    paddingHorizontal: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  pressed: { opacity: 0.8 },
  text: { fontSize: font.md, color: colors.muted, fontWeight: "600" },
  chev: { fontSize: 24, color: colors.muted },
});
