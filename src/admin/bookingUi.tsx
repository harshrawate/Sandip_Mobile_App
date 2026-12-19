import { StyleSheet, Text, View } from "react-native";
import type { BookingStatus } from "../api/types";
import { colors, font, radius, spacing } from "../theme";

export const STATUSES: BookingStatus[] = ["new", "contacted", "visited", "closed"];
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Booking time in India time, e.g. "19 Dec, 3:45 pm". */
export function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

const TINT: Record<BookingStatus, { bg: string; fg: string }> = {
  new: { bg: colors.green50, fg: colors.green700 },
  contacted: { bg: "#eff6ff", fg: "#1d4ed8" },
  visited: { bg: "#fefce8", fg: "#a16207" },
  closed: { bg: colors.surface, fg: colors.muted },
};

export function StatusBadge({ status }: { status: BookingStatus }) {
  const t = TINT[status];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }]}>
      <Text style={[styles.text, { color: t.fg }]}>{cap(status)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 2, alignSelf: "flex-start" },
  text: { fontSize: font.xs, fontWeight: "700" },
});
