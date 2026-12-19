import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AccessibilityInfo, Animated, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { colors, font, radius, spacing } from "../theme";

export function Spinner({ size = "small", label = "Loading" }: { size?: "small" | "large"; label?: string }) {
  return <ActivityIndicator size={size} color={colors.green600} accessibilityLabel={label} />;
}

export function PageLoader() {
  return (
    <View style={styles.page} accessibilityRole="progressbar" accessibilityLabel="Loading">
      <Spinner size="large" />
    </View>
  );
}

export function InlineLoader({ label = "Loading" }: { label?: string }) {
  return (
    <View style={styles.inline} accessibilityRole="progressbar" accessibilityLabel={label}>
      <Spinner />
      <Text style={styles.inlineText}>{label}</Text>
    </View>
  );
}

/** Opacity pulse; stays static when the OS asks to reduce motion. */
function Pulse({ style }: { style: ViewStyle }) {
  const opacity = useRef(new Animated.Value(1)).current;
  const [reduce, setReduce] = useState(false);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => alive && setReduce(!!v))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (reduce) {
      opacity.setValue(0.7);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.4, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduce, opacity]);

  return <Animated.View style={[styles.block, style, { opacity }]} />;
}

export function SkeletonCard() {
  return (
    <View testID="skeleton-card" style={styles.card} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Pulse style={{ aspectRatio: 1, width: "100%", borderRadius: 0 }} />
      <View style={styles.cardBody}>
        <Pulse style={{ height: 12, width: "50%" }} />
        <Pulse style={{ height: 16, width: "100%" }} />
        <Pulse style={{ height: 16, width: "33%" }} />
      </View>
    </View>
  );
}

export function SkeletonRows({ count = 4 }: { count?: number }) {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Loading">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} testID="skeleton-row" style={styles.row}>
          <Pulse style={{ height: 48, width: 48 }} />
          <View style={styles.rowText}>
            <Pulse style={{ height: 16, width: "66%" }} />
            <Pulse style={{ height: 12, width: "33%" }} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 240, alignItems: "center", justifyContent: "center" },
  inline: { flexDirection: "row", alignItems: "center", paddingVertical: spacing.sm },
  inlineText: { marginLeft: spacing.sm, fontSize: font.sm, color: colors.muted },
  block: { backgroundColor: colors.border, borderRadius: radius.sm },
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, overflow: "hidden", backgroundColor: colors.bg },
  cardBody: { padding: spacing.md, gap: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", padding: spacing.md, gap: spacing.md },
  rowText: { flex: 1, gap: spacing.sm },
});
