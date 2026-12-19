import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, font, radius, spacing } from "../theme";

interface Props {
  shown: number;
  total: number;
  loading: boolean;
  error: boolean;
  onMore: () => void;
  onRetry: () => void;
}

export function LoadMore({ shown, total, loading, error, onMore, onRetry }: Props) {
  if (total === 0 && shown === 0) return null;
  const more = shown < total;
  return (
    <View style={styles.wrap}>
      <Text style={styles.count}>{`Showing ${shown} of ${total}`}</Text>
      {error ? (
        <Text accessibilityRole="alert" style={styles.err}>
          Could not load more. Your list is unchanged.
        </Text>
      ) : null}
      {more || error ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: loading, busy: loading }}
          onPress={() => {
            if (loading) return;
            if (error) onRetry();
            else onMore();
          }}
          style={[styles.btn, loading && styles.dim]}
        >
          {loading ? <ActivityIndicator color={colors.green700} style={styles.spinner} /> : null}
          <Text style={styles.btnText}>{loading ? "Loading..." : error ? "Retry" : "Load more"}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing.lg },
  count: { fontSize: font.sm, color: colors.muted },
  err: { fontSize: font.sm, color: colors.danger },
  btn: {
    minHeight: 44,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  btnText: { fontSize: font.md, fontWeight: "600", color: colors.ink },
  spinner: { marginRight: spacing.sm },
  dim: { opacity: 0.6 },
});
