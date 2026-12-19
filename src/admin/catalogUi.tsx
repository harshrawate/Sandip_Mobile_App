import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Switch, Text, View } from "react-native";
import type { ApiClient } from "../api/client";
import { Button } from "../components/Button";
import { errorMessage } from "../lib/errors";
import { colors, font, radius, spacing } from "../theme";

// Lists stay mounted under the tab bar, so a save or delete in a form tells them to reload.
const listeners = new Set<() => void>();
export const notifyCatalogChanged = (): void => listeners.forEach((fn) => fn());
export function useCatalogChanged(reload: () => void): void {
  useEffect(() => {
    listeners.add(reload);
    return () => void listeners.delete(reload);
  }, [reload]);
}

/**
 * Number that changes every time the screen loses focus. Tab screens stay mounted, so a form screen uses it in its
 * fetch deps and as part of its form `key`: each visit starts from fresh server data and empty local state
 * (no leftover "created" id, no unsaved edits from a previous visit). Reuse it for every admin form screen.
 */
export function useVisitKey(): number {
  const [visit, setVisit] = useState(0);
  useFocusEffect(useCallback(() => () => setVisit((v) => v + 1), []));
  return visit;
}

/** Walks an admin list page by page until the row with `id` turns up (the backend has no admin get-by-id). */
export async function findById<T extends { id: number }>(api: ApiClient, path: string, id: number): Promise<T> {
  for (let offset = 0; ; offset += 100) {
    const { items, total } = await api.getPage<T>(path, { limit: 100, offset });
    const hit = items.find((x) => x.id === id);
    if (hit) return hit;
    if (!items.length || offset + items.length >= total) throw new Error("Not found");
  }
}

/** Matches a money field the way the backend parses it: plain digits, at most 2 decimals. */
export const PRICE_HELP = "Enter a plain amount like 1500 or 1499.50 (no commas, spaces or ₹).";

export function SwitchRow({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <View style={styles.switchRow}>
      <Text style={styles.switchLabel}>{label}</Text>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: colors.green600, false: colors.border }} thumbColor={colors.white} />
    </View>
  );
}

/** "Delete" button that asks "Yes, delete / Cancel" in place (Alert.alert does nothing on web). */
export function DeleteControl({ name, onConfirm }: { name: string; onConfirm: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function go() {
    setBusy(true);
    setErr("");
    try {
      await onConfirm();
    } catch (e) {
      setErr(errorMessage(e, "Could not delete."));
      setBusy(false);
    }
  }

  if (!asking) return <Button title="Delete" variant="danger" compact height={44} accessibilityLabel={`Delete ${name}`} onPress={() => setAsking(true)} />;
  return (
    <View style={styles.confirm}>
      <Text style={styles.confirmText}>{`Delete ${name}? This cannot be undone.`}</Text>
      <View style={styles.row}>
        <View style={styles.flex}>
          <Button title="Cancel" variant="secondary" compact height={44} disabled={busy} onPress={() => setAsking(false)} />
        </View>
        <View style={styles.flex}>
          <Button title="Yes, delete" variant="danger" compact height={44} busy={busy} onPress={go} />
        </View>
      </View>
      {err ? (
        <Text accessibilityRole="alert" style={styles.err}>
          {err}
        </Text>
      ) : null}
    </View>
  );
}

export function Badge({ label, tone = "muted" }: { label: string; tone?: "muted" | "green" | "red" }) {
  return (
    <View style={[styles.badge, tone === "green" && styles.badgeGreen, tone === "red" && styles.badgeRed]}>
      <Text style={[styles.badgeText, tone === "green" && { color: colors.green700 }, tone === "red" && { color: colors.danger }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48, marginBottom: spacing.sm },
  switchLabel: { flex: 1, fontSize: font.md, color: colors.ink },
  confirm: { gap: spacing.sm },
  confirmText: { fontSize: font.sm, color: colors.ink },
  row: { flexDirection: "row", gap: spacing.sm },
  flex: { flex: 1 },
  err: { fontSize: font.sm, color: colors.danger },
  badge: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  badgeGreen: { backgroundColor: colors.green50, borderColor: colors.green600 },
  badgeRed: { borderColor: colors.danger },
  badgeText: { fontSize: font.xs, fontWeight: "600", color: colors.muted },
});
