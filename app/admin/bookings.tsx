import * as Linking from "expo-linking";
import { useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useApi } from "../../src/api/ApiProvider";
import type { Booking, BookingStatus } from "../../src/api/types";
import { cap, formatWhen, STATUSES, StatusBadge } from "../../src/admin/bookingUi";
import { Button } from "../../src/components/Button";
import { Card } from "../../src/components/Card";
import { EmptyState } from "../../src/components/EmptyState";
import { ErrorRetry } from "../../src/components/ErrorRetry";
import { LoadMore } from "../../src/components/LoadMore";
import { SkeletonRows } from "../../src/components/Loader";
import { usePagedList } from "../../src/hooks/usePagedList";
import { errorMessage } from "../../src/lib/errors";
import { notifyCatalogChanged } from "../../src/admin/catalogUi";
import { phoneLinks } from "../../src/lib/links";
import { colors, font, radius, spacing } from "../../src/theme";

type Filter = BookingStatus | "all";

interface RowProps {
  booking: Booking;
  onChange: (id: number, status: BookingStatus) => Promise<void>;
}

function BookingRow({ booking: b, onChange }: RowProps) {
  const [busy, setBusy] = useState<BookingStatus | null>(null);
  const [err, setErr] = useState("");
  const links = phoneLinks(b.phone);
  const open = (url: string) => Linking.openURL(url).catch(() => undefined);

  async function change(status: BookingStatus) {
    setBusy(status);
    setErr("");
    try {
      await onChange(b.id, status);
    } catch (e) {
      setErr(errorMessage(e, "Could not update."));
    }
    setBusy(null);
  }

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <View style={styles.headMain}>
          <Text style={styles.name}>{b.name}</Text>
          <Text style={styles.sub} numberOfLines={1}>{b.product_name ?? "No product"}</Text>
          <Text style={styles.sub}>{`${b.phone} · ${formatWhen(b.created_at)}`}</Text>
        </View>
        <StatusBadge status={b.status} />
      </View>
      <View style={styles.actions}>
        <View style={styles.flex}>
          <Button title="Call" variant="secondary" compact accessibilityLabel={`Call ${b.name}`} onPress={() => open(links.tel)} />
        </View>
        <View style={styles.flex}>
          <Button title="WhatsApp" variant="secondary" compact numberOfLines={1} accessibilityLabel={`WhatsApp ${b.name}`} onPress={() => open(links.whatsapp)} />
        </View>
      </View>
      <View style={styles.actions}>
        {STATUSES.filter((s) => s !== b.status).map((s) => (
          <View key={s} style={styles.flex}>
            <Button
              title={cap(s)}
              compact
              height={44}
              numberOfLines={1}
              busy={busy === s}
              disabled={busy !== null}
              accessibilityLabel={`Mark ${b.name} as ${s}`}
              onPress={() => change(s)}
            />
          </View>
        ))}
      </View>
      {err ? (
        <Text accessibilityRole="alert" style={styles.err}>
          {err}
        </Text>
      ) : null}
    </Card>
  );
}

export default function Bookings() {
  const api = useApi();
  const [filter, setFilter] = useState<Filter>("all");
  const [refreshing, setRefreshing] = useState(false);
  const list = usePagedList<Booking>(
    (offset, limit) => api.getPage<Booking>("/api/admin/bookings", { status: filter === "all" ? undefined : filter, limit, offset }),
    [api, filter],
  );

  useEffect(() => {
    if (!list.loading) setRefreshing(false);
  }, [list.loading]);

  async function changeStatus(id: number, status: BookingStatus) {
    const updated = await api.patch<Booking>(`/api/admin/bookings/${id}`, { status });
    list.update((cur) => cur.map((x) => (x.id === id ? { ...x, status: updated.status, handled_by: updated.handled_by } : x)));
    notifyCatalogChanged();
  }

  const items = list.items ?? [];
  const header = (
    <View>
      <Text accessibilityRole="header" style={styles.title}>
        Bookings
      </Text>
      <View style={styles.chips} accessibilityLabel="Filter by status">
        {(["all", ...STATUSES] as Filter[]).map((s) => (
          <Pressable
            key={s}
            accessibilityRole="button"
            accessibilityLabel={`Show ${s === "all" ? "all" : s} bookings`}
            accessibilityState={{ selected: filter === s }}
            onPress={() => setFilter(s)}
            style={[styles.chip, filter === s && styles.chipOn]}
          >
            <Text style={[styles.chipText, filter === s && styles.chipTextOn]}>{cap(s)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );

  const empty = list.error ? (
    <ErrorRetry message={errorMessage(list.error, "Could not load bookings.")} onRetry={list.reload} />
  ) : list.items === null ? (
    <SkeletonRows count={3} />
  ) : (
    <EmptyState title="No bookings" />
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <FlatList
        data={items}
        keyExtractor={(b) => String(b.id)}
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
        renderItem={({ item }) => <BookingRow booking={item} onChange={changeStatus} />}
        ListFooterComponent={
          list.items !== null && !list.error ? (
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
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginBottom: spacing.lg },
  chip: { minHeight: 44, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, justifyContent: "center" },
  chipOn: { backgroundColor: colors.green700, borderColor: colors.green700 },
  chipText: { fontSize: font.sm, fontWeight: "600", color: colors.ink },
  chipTextOn: { color: colors.white },
  card: { gap: spacing.md },
  head: { flexDirection: "row", justifyContent: "space-between", gap: spacing.md },
  headMain: { flex: 1, gap: 2 },
  name: { fontSize: font.md, fontWeight: "600", color: colors.ink },
  sub: { fontSize: font.sm, color: colors.muted },
  actions: { flexDirection: "row", gap: spacing.sm },
  flex: { flex: 1 },
  err: { fontSize: font.sm, color: colors.danger },
});
