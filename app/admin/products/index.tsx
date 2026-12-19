import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Badge, DeleteControl, useCatalogChanged } from "../../../src/admin/catalogUi";
import { resolveMediaUrl } from "../../../src/api/client";
import { useApi } from "../../../src/api/ApiProvider";
import type { Product } from "../../../src/api/types";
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
import { formatINR } from "../../../src/lib/format";
import { colors, font, radius, spacing } from "../../../src/theme";

export default function Products() {
  const api = useApi();
  const router = useRouter();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const list = usePagedList<Product>((offset, limit) => api.getPage<Product>("/api/admin/products", { q: q || undefined, limit, offset }), [api, q]);
  useCatalogChanged(list.reload);

  // Search as you type, after a short pause.
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  useEffect(() => {
    if (!list.loading) setRefreshing(false);
  }, [list.loading]);

  async function remove(p: Product) {
    await api.del(`/api/admin/products/${p.id}`);
    list.update((cur) => cur.filter((x) => x.id !== p.id), -1);
  }

  const items = list.items ?? [];
  const header = (
    <View>
      <Text accessibilityRole="header" style={styles.title}>
        Products
      </Text>
      <Button title="Add product" onPress={() => router.push("/admin/products/new")} />
      <View style={styles.search}>
        <TextField label="Search products" value={text} onChangeText={setText} placeholder="Name or brand" returnKeyType="search" autoCorrect={false} />
      </View>
    </View>
  );
  const empty = list.error ? (
    <ErrorRetry message={errorMessage(list.error, "Could not load products.")} onRetry={list.reload} />
  ) : list.items === null ? (
    <SkeletonRows count={3} />
  ) : (
    <EmptyState title={q ? "No products match your search" : "No products yet"} />
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <FlatList
        data={items}
        keyExtractor={(p) => String(p.id)}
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
        renderItem={({ item: p }) => {
          const uri = resolveMediaUrl(p.images[0]?.url);
          return (
            <Card style={styles.card}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${p.name}`} onPress={() => router.push(`/admin/products/${p.id}`)} style={styles.row}>
                {uri ? <Image source={{ uri }} contentFit="cover" style={styles.thumb} accessible={false} /> : <View style={[styles.thumb, styles.noPhoto]} />}
                <View style={styles.main}>
                  <Text style={styles.name} numberOfLines={2}>
                    {p.name}
                  </Text>
                  <Text style={styles.sub} numberOfLines={1}>
                    {`${p.brand || "No brand"} · ${formatINR(p.price)}`}
                  </Text>
                  <View style={styles.badges}>
                    {p.is_hidden ? <Badge label="Hidden" tone="red" /> : null}
                    {p.is_featured ? <Badge label="Featured" tone="green" /> : null}
                    {!p.is_available ? <Badge label="Unavailable" /> : null}
                  </View>
                </View>
              </Pressable>
              {isAdmin ? <DeleteControl name={p.name} onConfirm={() => remove(p)} /> : null}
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
  search: { marginTop: spacing.lg },
  card: { gap: spacing.md },
  row: { flexDirection: "row", gap: spacing.md, minHeight: 64 },
  thumb: { width: 64, height: 64, borderRadius: radius.md, backgroundColor: colors.surface },
  noPhoto: { borderWidth: 1, borderColor: colors.border },
  main: { flex: 1, gap: 2 },
  name: { fontSize: font.md, fontWeight: "600", color: colors.ink },
  sub: { fontSize: font.sm, color: colors.muted },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs, marginTop: spacing.xs },
});
