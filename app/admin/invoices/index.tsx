import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Badge, useCatalogChanged } from "../../../src/admin/catalogUi";
import { balanceDue, showDate } from "../../../src/admin/invoiceTypes";
import { useApi } from "../../../src/api/ApiProvider";
import type { InvoiceSummary } from "../../../src/api/types";
import { Button } from "../../../src/components/Button";
import { Card } from "../../../src/components/Card";
import { EmptyState } from "../../../src/components/EmptyState";
import { ErrorRetry } from "../../../src/components/ErrorRetry";
import { LoadMore } from "../../../src/components/LoadMore";
import { SkeletonRows } from "../../../src/components/Loader";
import { TextField } from "../../../src/components/TextField";
import { usePagedList } from "../../../src/hooks/usePagedList";
import { errorMessage } from "../../../src/lib/errors";
import { formatINR } from "../../../src/lib/format";
import { isIsoDate } from "../../../src/lib/validators";
import { colors, font, radius, spacing } from "../../../src/theme";

type Filter = "" | "active" | "cancelled";
const CHIPS: { id: Filter; label: string }[] = [
  { id: "", label: "All" },
  { id: "active", label: "Active" },
  { id: "cancelled", label: "Cancelled" },
];

const dateProblem = (v: string): string | undefined => (v.trim() && !isIsoDate(v.trim()) ? "Enter a real date like 2026-12-19." : undefined);

export default function Invoices() {
  const api = useApi();
  const router = useRouter();
  const [status, setStatus] = useState<Filter>("");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [fromText, setFromText] = useState("");
  const [toText, setToText] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  // Only complete, real dates filter the list; half-typed ones are ignored (and flagged under the field).
  const from = isIsoDate(fromText.trim()) ? fromText.trim() : "";
  const to = isIsoDate(toText.trim()) ? toText.trim() : "";
  const badRange = !!from && !!to && from > to;

  const list = usePagedList<InvoiceSummary>(
    async (offset, limit) => {
      if (badRange) return { items: [], total: 0 };
      return api.getPage<InvoiceSummary>("/api/admin/invoices", { status: status || undefined, q: q || undefined, date_from: from || undefined, date_to: to || undefined, limit, offset });
    },
    [api, status, q, from, to, badRange],
  );
  useCatalogChanged(list.reload);

  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  useEffect(() => {
    if (!list.loading) setRefreshing(false);
  }, [list.loading]);

  const items = list.items ?? [];
  const header = (
    <View>
      <Text accessibilityRole="header" style={styles.title}>
        Invoices
      </Text>
      <Button title="New invoice" onPress={() => router.push("/admin/invoices/new")} />
      <View style={styles.chips}>
        {CHIPS.map((c) => (
          <Pressable
            key={c.label}
            accessibilityRole="button"
            accessibilityLabel={`Show ${c.label} invoices`}
            accessibilityState={{ selected: status === c.id }}
            onPress={() => setStatus(c.id)}
            style={[styles.chip, status === c.id && styles.chipOn]}
          >
            <Text style={[styles.chipText, status === c.id && styles.chipTextOn]}>{c.label}</Text>
          </Pressable>
        ))}
      </View>
      <TextField label="Search invoices" value={text} onChangeText={setText} placeholder="Number or customer" returnKeyType="search" autoCorrect={false} />
      <View style={styles.dates}>
        <View style={styles.flex}>
          <TextField label="From date" value={fromText} onChangeText={setFromText} placeholder="YYYY-MM-DD" autoCorrect={false} error={dateProblem(fromText)} />
        </View>
        <View style={styles.flex}>
          <TextField label="To date" value={toText} onChangeText={setToText} placeholder="YYYY-MM-DD" autoCorrect={false} error={dateProblem(toText)} />
        </View>
      </View>
      {badRange ? (
        <Text accessibilityRole="alert" style={styles.err}>
          The From date must be on or before the To date.
        </Text>
      ) : null}
    </View>
  );
  const empty = badRange ? undefined : list.error ? (
    <ErrorRetry message={errorMessage(list.error, "Could not load invoices.")} onRetry={list.reload} />
  ) : list.items === null ? (
    <SkeletonRows count={3} />
  ) : (
    <EmptyState title="No invoices found" />
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <FlatList
        data={items}
        keyExtractor={(i) => String(i.id)}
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
        renderItem={({ item: i }) => (
          <Card>
            <Pressable accessibilityRole="button" accessibilityLabel={`Open ${i.number}`} onPress={() => router.push(`/admin/invoices/${i.id}`)} style={styles.row}>
              <View style={styles.top}>
                <View style={styles.flex}>
                  <Text style={styles.number}>{i.number}</Text>
                  <Text style={styles.name} numberOfLines={2}>
                    {i.customer_name}
                  </Text>
                  <Text style={styles.sub}>{showDate(i.date)}</Text>
                </View>
                <View style={styles.right}>
                  <Badge label={i.status === "cancelled" ? "Cancelled" : "Active"} tone={i.status === "cancelled" ? "red" : "green"} />
                  <Text style={styles.total}>{formatINR(i.total, 2)}</Text>
                </View>
              </View>
              <View style={styles.bottom}>
                <Text style={styles.sub}>{`Paid ${formatINR(i.amount_paid, 2)}`}</Text>
                <Text style={styles.sub}>{`Balance due ${formatINR(balanceDue(i.total, i.amount_paid), 2)}`}</Text>
              </View>
            </Pressable>
          </Card>
        )}
        ListFooterComponent={
          list.items !== null && !list.error && !badRange ? (
            <LoadMore shown={items.length} total={list.total} loading={list.loadingMore} error={list.moreError} onMore={list.loadMore} onRetry={list.loadMore} />
          ) : undefined
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  title: { fontSize: font.xl, fontWeight: "700", color: colors.green700, marginBottom: spacing.md },
  chips: { flexDirection: "row", gap: spacing.sm, marginVertical: spacing.lg },
  chip: { minHeight: 44, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, justifyContent: "center" },
  chipOn: { backgroundColor: colors.green700, borderColor: colors.green700 },
  chipText: { fontSize: font.sm, fontWeight: "600", color: colors.ink },
  chipTextOn: { color: colors.white },
  dates: { flexDirection: "row", gap: spacing.sm },
  flex: { flex: 1 },
  err: { color: colors.danger, fontSize: font.sm, marginBottom: spacing.md },
  row: { gap: spacing.sm, minHeight: 48 },
  top: { flexDirection: "row", justifyContent: "space-between", gap: spacing.md },
  right: { alignItems: "flex-end", gap: spacing.xs },
  number: { fontSize: font.md, fontWeight: "700", color: colors.ink },
  name: { fontSize: font.md, color: colors.ink },
  sub: { fontSize: font.sm, color: colors.muted },
  total: { fontSize: font.lg, fontWeight: "700", color: colors.ink },
  bottom: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
});
