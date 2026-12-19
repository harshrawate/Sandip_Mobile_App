import { Pressable, StyleSheet, Text } from "react-native";
import { colors, font, radius, spacing } from "../theme";

export function CategoryTile({ name, width, onPress }: { name: string; width: number; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name} category`}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, { width }, pressed && styles.pressed]}
    >
      <Text style={styles.name} numberOfLines={2}>
        {name}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    minHeight: 72,
    justifyContent: "center",
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.green50,
  },
  pressed: { opacity: 0.85 },
  name: { fontSize: font.md, fontWeight: "600", color: colors.green700 },
});
