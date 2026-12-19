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

/** Tracks the OS reduce-motion setting; one query/subscription per consumer, shared by Pulse via props. */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => alive && setReduce(!!v))
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener?.("reduceMotionChanged", (v) => setReduce(!!v));
    return () => {
      alive = false;
      sub?.remove();
    };
  }, []);
  return reduce;
}

/** Opacity pulse; stays static when `reduce` is set. */
export function Pulse({ style, reduce }: { style: ViewStyle; reduce: boolean }) {
  const opacity = useRef(new Animated.Value(1)).current;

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

  return <Animated.View testID="pulse" style={[styles.block, style, { opacity }]} />;
}

export function SkeletonCard() {
  const reduce = useReduceMotion();
  return (
    <View testID="skeleton-card" style={styles.card} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Pulse reduce={reduce} style={{ aspectRatio: 1, width: "100%", borderRadius: 0 }} />
      <View style={styles.cardBody}>
        <Pulse reduce={reduce} style={{ height: 12, width: "50%" }} />
        <Pulse reduce={reduce} style={{ height: 16, width: "100%" }} />
        <Pulse reduce={reduce} style={{ height: 16, width: "33%" }} />
      </View>
    </View>
  );
}

export function SkeletonRows({ count = 4 }: { count?: number }) {
  const reduce = useReduceMotion();
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Loading">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} testID="skeleton-row" style={styles.row}>
          <Pulse reduce={reduce} style={{ height: 48, width: 48 }} />
          <View style={styles.rowText}>
            <Pulse reduce={reduce} style={{ height: 16, width: "66%" }} />
            <Pulse reduce={reduce} style={{ height: 12, width: "33%" }} />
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
