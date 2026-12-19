import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";
import { colors, font, radius, spacing } from "../theme";

type Variant = "primary" | "secondary" | "danger";

interface Props {
  title: string;
  onPress: () => void;
  variant?: Variant;
  busy?: boolean;
  disabled?: boolean;
  numberOfLines?: number;
  accessibilityLabel?: string;
  /** Minimum height in dp (default 48). */
  height?: number;
  /** Smaller horizontal padding for tight rows. */
  compact?: boolean;
}

const BG: Record<Variant, string> = { primary: colors.green700, secondary: colors.bg, danger: colors.danger };
const FG: Record<Variant, string> = { primary: colors.white, secondary: colors.green700, danger: colors.white };

export function Button({ title, onPress, variant = "primary", busy = false, disabled = false, numberOfLines, accessibilityLabel, height, compact }: Props) {
  const inactive = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: inactive, busy }}
      onPress={() => {
        if (inactive) return;
        onPress();
      }}
      style={({ pressed }) => [
        styles.base,
        height ? { minHeight: height } : null,
        compact ? { paddingHorizontal: spacing.sm } : null,
        { backgroundColor: BG[variant], borderColor: variant === "secondary" ? colors.green700 : BG[variant] },
        (disabled || busy) && styles.dim,
        pressed && !inactive && styles.pressed,
      ]}
    >
      {busy ? <ActivityIndicator color={FG[variant]} style={styles.spinner} /> : null}
      <Text numberOfLines={numberOfLines} style={[styles.text, { color: FG[variant] }]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  text: { fontSize: font.md, fontWeight: "600" },
  spinner: { marginRight: spacing.sm },
  dim: { opacity: 0.6 },
  pressed: { opacity: 0.85 },
});
