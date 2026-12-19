import { StyleSheet, Text, View } from "react-native";
import { colors, font, spacing } from "../../src/theme";

// Placeholder until Task 10 builds the real staff login.
export default function AdminLogin() {
  return (
    <View style={styles.c}>
      <Text accessibilityRole="header" style={styles.t}>
        Staff login (coming in Task 10)
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  c: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.lg, backgroundColor: colors.bg },
  t: { fontSize: font.xl, fontWeight: "700", color: colors.green700, textAlign: "center" },
});
