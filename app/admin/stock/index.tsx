import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { DeleteControl, notifyCatalogChanged, useCatalogChanged } from "../../../src/admin/catalogUi";
import { useApi } from "../../../src/api/ApiProvider";
import type { StockEntry, StockReport } from "../../../src/api/types";
import { useAuth } from "../../../src/auth/AuthContext";
import { Button } from "../../../src/components/Button";
import { Card } from "../../../src/components/Card";
import { EmptyState } from "../../../src/components/EmptyState";
import { ErrorRetry } from "../../../src/components/ErrorRetry";
import { LoadMore } from "../../../src/components/LoadMore";
import { SkeletonRows } from "../../../src/components/Loader";
import { TextField } from "../../../src/components/TextField";
import { usePagedList } from "../../../src/hooks/usePagedList";
import { errorMessage } from "../../../src/lib/errors";
import { formatINR, todayIST } from "../../../src/lib/format";
import { isIsoDate } from "../../../src/lib/validators";
import { colors, font, radius, spacing } from "../../../src/theme";

type Mode = "log" | "report";
type Period = "day" | "week" | "month";
const PERIODS: { key: Period; label: string }[] = [
  { key: "day", label: "Day" },
  { key: "week", label: "Week" },
  { key: "month", label: "Month" },
];

type Meta = Pick<StockReport, "from" | "to" | "total_items" | "total_value">;

/** Exact line total (qty x unit cost) via integer paise, so no float drift. */
const lineTotal = (qty: number, cost: string): string => ((qty * Math.round(Number(cost) * 100)) / 100).toFixed(2);

export default function Stock() {
  const api = useApi();
  const router = useRouter();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [mode, setMode] = useState<Mode>("log");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [period, setPeriod] = useState<Period>("day");
  const [dateText, setDateText] = useState(todayIST());
  const [date, setDate] = useState(todayIST());
  // Report totals per period+date, so a late response for an old selection can never show under a new one.
  const [metas, setMetas] = useState<Record<string, Meta>>({});
  const [refreshing, setRefreshing] = useState(false);
  const metaKey = `${period}|${date}`;

  const list = usePagedList<StockEntry>(async (offset, limit) => {
    if (mode === "log") return api.getPage<StockEntry>("/api/admin/stock", { q: q || undefined, limit, offset });
    const key = metaKey;
    const { data, total } = await api.getWithTotal<StockReport>("/api/admin/stock/report", { period, date, limit, offset });
    setMetas((m) => ({ ...m, [key]: { from: data.from, to: data.to, total_items: data.total_items, total_value: data.total_value } }));
    return { items: data.entries, total };
  }, [api, mode, q, period, date]);
  useCatalogChanged(list.refresh);

  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  useEffect(() => {
    if (isIsoDate(dateText.trim())) setDate(dateText.trim());
  }, [dateText]);
  useEffect(() => {
    if (!list.loading) setRefreshing(false);
  }, [list.loading]);

  async function remove(e: StockEntry) {
    await api.del(`/api/admin/stock/${e.id}`);
    list.update((cur) => cur.filter((x) => x.id !== e.id), -1);
    notifyCatalogChanged();
  }

  const meta = metas[metaKey];
  const items = list.items ?? [];
  const header = (
    <View>
      <Text accessibilityRole="header" style={styles.title}>
        Stock
      </Text>
      <Button title="Add stock entry" onPress={() => router.push("/admin/stock/new")} />
      <View style={[styles.chips, styles.gapTop]}>
        {(["log", "report"] as Mode[]).map((m) => (
          <Chip key={m} label={m === "log" ? "Log" : "Report"} on={mode === m} onPress={() => setMode(m)} />
        ))}
      </View>
      {mode === "log" ? (
        <TextField label="Search stock" value={text} onChangeText={setText} placeholder="Item or supplier" returnKeyType="search" autoCorrect={false} />
      ) : (
        <View>
          <View style={styles.chips}>
            {PERIODS.map((p) => (
              <Chip key={p.key} label={p.label} on={period === p.key} onPress={() => setPeriod(p.key)} />
            ))}
          </View>
          <TextField
            label="Report date"
            value={dateText}
            onChangeText={setDateText}
            error={dateText.trim() && !isIsoDate(dateText.trim()) ? "Enter a real date like 2026-12-19." : undefined}
            placeholder="YYYY-MM-DD"
            autoCorrect={false}
          />
          {meta ? (
            <View>
              <Text style={styles.range}>{meta.from === meta.to ? meta.from : `${meta.from} to ${meta.to}`}</Text>
              <View style={styles.totals}>
                <Card style={styles.total} accessibilityLabel={`Total items: ${meta.total_items}`}>
                  <Text style={styles.totalLabel}>Total items</Text>
                  <Text style={styles.totalValue}>{meta.total_items}</Text>
                </Card>
                <Card style={styles.total} accessibilityLabel={`Total value: ${formatINR(meta.total_value, 2)}`}>
                  <Text style={styles.totalLabel}>Total value</Text>
                  <Text style={styles.totalValue}>{formatINR(meta.total_value, 2)}</Text>
                </Card>
              </View>
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
  const empty = list.error ? (
    <ErrorRetry message={errorMessage(list.error, mode === "log" ? "Could not load stock." : "Could not load the stock report.")} onRetry={list.reload} />
  ) : list.items === null ? (
    <SkeletonRows count={3} />
  ) : (
    <EmptyState title={mode === "log" ? (q ? "No stock entries match your search" : "No stock entries yet") : "No stock entries in this period."} />
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <FlatList
        data={items}
        keyExtractor={(e) => String(e.id)}
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              list.reload();
            }}
            colors={[colors.green700]}
          />
        }
        renderItem={({ item: e }) => (
          <Card style={styles.card}>
            <View style={styles.main}>
              <View style={styles.flex}>
                <Text style={styles.name}>{e.item_name}</Text>
                <Text style={styles.sub}>{e.supplier ? `${e.entry_date} · ${e.supplier}` : e.entry_date}</Text>
                <Text style={styles.sub}>{`${e.quantity} x ${formatINR(e.unit_cost, 2)}`}</Text>
                {e.note ? <Text style={styles.note}>{e.note}</Text> : null}
              </View>
              <Text style={styles.line}>{formatINR(lineTotal(e.quantity, e.unit_cost), 2)}</Text>
            </View>
            {isAdmin ? (
              <>
                <Button title="Edit" variant="secondary" compact height={44} accessibilityLabel={`Edit ${e.item_name}`} onPress={() => router.push(`/admin/stock/${e.id}`)} />
                <DeleteControl name={e.item_name} onConfirm={() => remove(e)} />
              </>
            ) : null}
          </Card>
        )}
        ListFooterComponent={
          list.items !== null && !list.error ? (
            <LoadMore shown={items.length} total={list.total} loading={list.loadingMore} error={list.moreError} onMore={list.loadMore} onRetry={list.loadMore} />
          ) : undefined
        }
      />
    </SafeAreaView>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={onPress} style={[styles.chip, on && styles.chipOn]}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  title: { fontSize: font.xl, fontWeight: "700", color: colors.green700, marginBottom: spacing.md },
  gapTop: { marginTop: spacing.lg },
  chips: { flexDirection: "row", gap: spacing.sm, marginBottom: spacing.lg },
  chip: { minHeight: 44, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, justifyContent: "center" },
  chipOn: { backgroundColor: colors.green700, borderColor: colors.green700 },
  chipText: { fontSize: font.sm, fontWeight: "600", color: colors.ink },
  chipTextOn: { color: colors.white },
  range: { fontSize: font.sm, color: colors.muted, marginBottom: spacing.sm },
  totals: { flexDirection: "row", gap: spacing.md, marginBottom: spacing.lg },
  total: { flex: 1 },
  totalLabel: { fontSize: font.xs, color: colors.muted },
  totalValue: { fontSize: font.lg, fontWeight: "700", color: colors.ink },
  card: { gap: spacing.md },
  main: { flexDirection: "row", gap: spacing.md },
  flex: { flex: 1, gap: 2 },
  name: { fontSize: font.md, fontWeight: "600", color: colors.ink },
  sub: { fontSize: font.sm, color: colors.muted },
  note: { fontSize: font.sm, color: colors.muted, fontStyle: "italic" },
  line: { fontSize: font.md, fontWeight: "700", color: colors.ink },
});
