import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, font, spacing } from "../theme";

/** Top bar with a back button for stack-like screens that live inside the tab group. */
export function BackHeader({ title }: { title: string }) {
  const router = useRouter();
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.safe}>
      <View style={styles.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={back} hitSlop={8} style={styles.back}>
          <Text style={styles.arrow}>{"‹"}</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>
          {title}
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { backgroundColor: colors.bg },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 56,
    paddingHorizontal: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  back: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
  arrow: { fontSize: 32, lineHeight: 36, color: colors.green700 },
  title: { flex: 1, fontSize: font.lg, fontWeight: "700", color: colors.ink },
});
