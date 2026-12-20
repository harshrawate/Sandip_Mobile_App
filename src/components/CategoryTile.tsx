import { Pressable, StyleSheet, Text } from "react-native";
import { colors, font, radius, spacing } from "../theme";

export function CategoryTile({ name, icon, width, onPress }: { name: string; icon?: string; width: number; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name} category`}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, { width }, pressed && styles.pressed]}
    >
      {icon ? (
        <Text style={styles.icon} accessibilityElementsHidden importantForAccessibility="no">
          {icon}
        </Text>
      ) : null}
      <Text style={styles.name} numberOfLines={2}>
        {name}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    minHeight: 96,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: "#bbf7d0",
    backgroundColor: colors.green50,
  },
  pressed: { opacity: 0.85 },
  icon: { fontSize: 30, lineHeight: 38 },
  name: { fontSize: font.sm, fontWeight: "600", color: "#166534", textAlign: "center" },
});
