import { StyleSheet, Text, View } from "react-native";
import { isMockMode } from "../api/client";
import { colors, font, radius, spacing } from "../theme";

/** "Demo data" badge; renders only on the in-memory mock backend. */
export function DemoChip() {
  if (!isMockMode()) return null;
  return (
    <View style={styles.chip} accessibilityLabel="Demo data">
      <Text style={styles.text}>Demo data</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignSelf: "flex-start",
    backgroundColor: colors.green50,
    borderColor: colors.green600,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  text: { color: colors.green700, fontSize: font.xs, fontWeight: "600" },
});
