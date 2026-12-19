import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Badge, DeleteControl, SwitchRow, useCatalogChanged } from "../../../src/admin/catalogUi";
import { resolveMediaUrl } from "../../../src/api/client";
import { useApi } from "../../../src/api/ApiProvider";
import type { Offer } from "../../../src/api/types";
import { useAuth } from "../../../src/auth/AuthContext";
import { Button } from "../../../src/components/Button";
import { Card } from "../../../src/components/Card";
import { EmptyState } from "../../../src/components/EmptyState";
import { ErrorRetry } from "../../../src/components/ErrorRetry";
import { LoadMore } from "../../../src/components/LoadMore";
import { SkeletonRows } from "../../../src/components/Loader";
import { usePagedList } from "../../../src/hooks/usePagedList";
import { errorMessage } from "../../../src/lib/errors";
import { colors, font, radius, spacing } from "../../../src/theme";

const dates = (o: Offer): string => (o.starts_on || o.ends_on ? `${o.starts_on ?? "any time"} to ${o.ends_on ?? "no end"}` : "Always on");

export default function Offers() {
  const api = useApi();
  const router = useRouter();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const list = usePagedList<Offer>((offset, limit) => api.getPage<Offer>("/api/admin/offers", { limit, offset }), [api]);
  useCatalogChanged(list.reload);
  useEffect(() => {
    if (!list.loading) setRefreshing(false);
  }, [list.loading]);

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setMessage(errorMessage(e, "Could not update. Check your connection and try again."));
    }
    setBusy(false);
  }

  const move = (o: Offer, direction: "up" | "down") =>
    act(async () => {
      const ordered = await api.post<Offer[]>(`/api/admin/offers/${o.id}/move`, { direction });
      const rank = new Map(ordered.map((x, i) => [x.id, i]));
      const sortOrder = new Map(ordered.map((x) => [x.id, x.sort_order]));
      list.update((cur) =>
        cur.map((x) => ({ ...x, sort_order: sortOrder.get(x.id) ?? x.sort_order })).sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0)),
      );
    });

  const toggle = (o: Offer, is_active: boolean) =>
    act(async () => {
      const updated = await api.patch<Offer>(`/api/admin/offers/${o.id}`, { is_active });
      list.update((cur) => cur.map((x) => (x.id === o.id ? { ...x, is_active: updated.is_active } : x)));
    });

  async function remove(o: Offer) {
    await api.del(`/api/admin/offers/${o.id}`);
    list.update((cur) => cur.filter((x) => x.id !== o.id), -1);
  }

  const items = list.items ?? [];
  const header = (
    <View>
      <Text accessibilityRole="header" style={styles.title}>
        Offers
      </Text>
      <Button title="Add offer" onPress={() => router.push("/admin/offers/new")} />
      {message ? (
        <Text accessibilityRole="alert" style={styles.err}>
          {message}
        </Text>
      ) : null}
      <View style={{ height: spacing.lg }} />
    </View>
  );
  const empty = list.error ? (
    <ErrorRetry message={errorMessage(list.error, "Could not load offers.")} onRetry={list.reload} />
  ) : list.items === null ? (
    <SkeletonRows count={3} />
  ) : (
    <EmptyState title="No offers yet" />
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <FlatList
        data={items}
        keyExtractor={(o) => String(o.id)}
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
        renderItem={({ item: o, index }) => {
          const uri = resolveMediaUrl(o.image_url);
          const last = index === items.length - 1 && items.length >= list.total;
          return (
            <Card style={styles.card}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${o.title}`} onPress={() => router.push(`/admin/offers/${o.id}`)} style={styles.row}>
                {uri ? <Image source={{ uri }} contentFit="cover" style={styles.thumb} accessible={false} /> : <View style={styles.thumb} />}
                <View style={styles.main}>
                  <Text testID="offer-title" style={styles.name} numberOfLines={2}>
                    {o.title}
                  </Text>
                  <Text style={styles.sub} numberOfLines={1}>
                    {o.link_url ?? "No link"}
                  </Text>
                  <Text style={styles.sub}>{dates(o)}</Text>
                  {!o.is_active ? <Badge label="Off" /> : null}
                </View>
              </Pressable>
              <SwitchRow label={`Active: ${o.title}`} value={o.is_active} onChange={(v) => toggle(o, v)} disabled={busy} />
              <View style={styles.actions}>
                <View style={styles.flex}>
                  <Button title="Up" variant="secondary" compact height={44} disabled={busy || index === 0} accessibilityLabel={`Move ${o.title} up`} onPress={() => move(o, "up")} />
                </View>
                <View style={styles.flex}>
                  <Button title="Down" variant="secondary" compact height={44} disabled={busy || last} accessibilityLabel={`Move ${o.title} down`} onPress={() => move(o, "down")} />
                </View>
              </View>
              {isAdmin ? <DeleteControl name={o.title} onConfirm={() => remove(o)} /> : null}
            </Card>
          );
        }}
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
  card: { gap: spacing.sm },
  row: { flexDirection: "row", gap: spacing.md, minHeight: 64 },
  thumb: { width: 96, height: 64, borderRadius: radius.md, backgroundColor: colors.surface },
  main: { flex: 1, gap: 2, alignItems: "flex-start" },
  name: { fontSize: font.md, fontWeight: "600", color: colors.ink },
  sub: { fontSize: font.sm, color: colors.muted },
  actions: { flexDirection: "row", gap: spacing.sm },
  flex: { flex: 1 },
  err: { color: colors.danger, fontSize: font.sm, marginTop: spacing.md },
});
