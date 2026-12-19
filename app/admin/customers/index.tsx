import * as Linking from "expo-linking";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Badge, DeleteControl, notifyCatalogChanged, useCatalogChanged } from "../../../src/admin/catalogUi";
import { useApi } from "../../../src/api/ApiProvider";
import type { Customer } from "../../../src/api/types";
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
import { phoneLinks } from "../../../src/lib/links";
import { colors, font, radius, spacing } from "../../../src/theme";

type Sort = "dues_desc" | "name";
const SORTS: { key: Sort; label: string }[] = [
  { key: "dues_desc", label: "Highest dues" },
  { key: "name", label: "Name" },
];

export default function Customers() {
  const api = useApi();
  const router = useRouter();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("dues_desc");
  const [refreshing, setRefreshing] = useState(false);
  const list = usePagedList<Customer>((offset, limit) => api.getPage<Customer>("/api/admin/customers", { q: q || undefined, sort, limit, offset }), [api, q, sort]);
  useCatalogChanged(list.reload);

  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  useEffect(() => {
    if (!list.loading) setRefreshing(false);
  }, [list.loading]);

  async function remove(c: Customer) {
    await api.del(`/api/admin/customers/${c.id}`);
    list.update((cur) => cur.filter((x) => x.id !== c.id), -1);
    notifyCatalogChanged();
  }

  const items = list.items ?? [];
  const header = (
    <View>
      <Text accessibilityRole="header" style={styles.title}>
        Customers
      </Text>
      <Button title="Add customer" onPress={() => router.push("/admin/customers/new")} />
      <View style={styles.search}>
        <TextField label="Search customers" value={text} onChangeText={setText} placeholder="Name or phone" returnKeyType="search" autoCorrect={false} />
      </View>
      <View style={styles.chips}>
        {SORTS.map((s) => (
          <Pressable
            key={s.key}
            accessibilityRole="button"
            accessibilityLabel={`Sort by ${s.label}`}
            accessibilityState={{ selected: sort === s.key }}
            onPress={() => setSort(s.key)}
            style={[styles.chip, sort === s.key && styles.chipOn]}
          >
            <Text style={[styles.chipText, sort === s.key && styles.chipTextOn]}>{s.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
  const empty = list.error ? (
    <ErrorRetry message={errorMessage(list.error, "Could not load customers.")} onRetry={list.reload} />
  ) : list.items === null ? (
    <SkeletonRows count={3} />
  ) : (
    <EmptyState title={q ? "No customers match your search" : "No customers yet"} />
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <FlatList
        data={items}
        keyExtractor={(c) => String(c.id)}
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
        renderItem={({ item: c }) => (
          <Card style={styles.card}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${c.name}`} onPress={() => router.push(`/admin/customers/${c.id}`)} style={styles.main}>
              <Text style={styles.name} numberOfLines={2}>
                {c.name}
              </Text>
              <Text style={styles.sub}>{c.phone}</Text>
              {c.address ? (
                <Text style={styles.sub} numberOfLines={2}>
                  {c.address}
                </Text>
              ) : null}
              <View style={styles.badges}>{Number(c.dues) > 0 ? <Badge label={`Dues ${formatINR(c.dues, 2)}`} tone="red" /> : <Badge label="No dues" tone="green" />}</View>
            </Pressable>
            <Button
              title="Call"
              variant="secondary"
              compact
              height={44}
              accessibilityLabel={`Call ${c.name}`}
              onPress={() => Linking.openURL(phoneLinks(c.phone).tel).catch(() => undefined)}
            />
            {isAdmin ? <DeleteControl name={c.name} onConfirm={() => remove(c)} /> : null}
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

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  title: { fontSize: font.xl, fontWeight: "700", color: colors.green700, marginBottom: spacing.md },
  search: { marginTop: spacing.lg },
  chips: { flexDirection: "row", gap: spacing.sm, marginBottom: spacing.lg },
  chip: { minHeight: 44, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, justifyContent: "center" },
  chipOn: { backgroundColor: colors.green700, borderColor: colors.green700 },
  chipText: { fontSize: font.sm, fontWeight: "600", color: colors.ink },
  chipTextOn: { color: colors.white },
  card: { gap: spacing.md },
  main: { gap: 2, minHeight: 48 },
  name: { fontSize: font.md, fontWeight: "600", color: colors.ink },
  sub: { fontSize: font.sm, color: colors.muted },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs, marginTop: spacing.xs },
});
