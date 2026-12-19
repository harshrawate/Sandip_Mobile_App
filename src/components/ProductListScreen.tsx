import { useRouter } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useApi } from "../api/ApiProvider";
import type { Product } from "../api/types";
import { useFetch } from "../hooks/useFetch";
import { usePagedList } from "../hooks/usePagedList";
import { errorMessage } from "../lib/errors";
import { colors, font, radius, spacing } from "../theme";
import { EmptyState } from "./EmptyState";
import { ErrorRetry } from "./ErrorRetry";
import { activeFilterCount, FilterSheet, NO_FILTERS, type Filters } from "./FilterSheet";
import { LoadMore } from "./LoadMore";
import { ProductCard } from "./ProductCard";
import { SkeletonCard } from "./Loader";

interface Props {
  /** Category slug preset; also scopes the brand list. */
  category?: string;
  featured?: boolean;
  /** Initial search term (route param); a change replaces the current term. */
  initialQ?: string;
  /** Shown above the search row (e.g. the offers carousel). */
  header?: ReactNode;
  heading: string;
}

/** Search + filter + sort + paged 2-column grid shared by the Shop and Category screens. */
export function ProductListScreen({ category, featured, initialQ = "", header, heading }: Props) {
  const api = useApi();
  const router = useRouter();
  const { width: winW } = useWindowDimensions();
  const cols = winW < 600 ? 2 : winW < 900 ? 3 : 4;
  const cell = { width: `${100 / cols}%` as const, padding: spacing.xs };
  const [text, setText] = useState(initialQ);
  const [q, setQ] = useState(initialQ.trim());
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [sheet, setSheet] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    setText(initialQ);
    setQ(initialQ.trim());
  }, [initialQ]);

  const list = usePagedList<Product>(
    (offset, limit) =>
      api.getPage<Product>("/api/products", {
        category,
        q: q || undefined,
        brand: filters.brand || undefined,
        min_price: filters.min_price || undefined,
        max_price: filters.max_price || undefined,
        sort: filters.sort === "newest" ? undefined : filters.sort,
        featured: featured ? true : undefined,
        limit,
        offset,
      }),
    [api, category, q, featured, filters.brand, filters.min_price, filters.max_price, filters.sort],
  );

  // Whole-category brands (not just the loaded pages) from their own endpoint.
  const brands = useFetch(() => api.get<string[]>("/api/products/brands", { category, q: q || undefined }), [api, category, q]);

  useEffect(() => {
    if (!list.loading) setRefreshing(false);
  }, [list.loading]);

  const count = activeFilterCount(filters);
  const items = list.items ?? [];
  const title = q ? `Results for "${q}"` : heading;

  const top = (
    <View>
      {header}
      <Text accessibilityRole="header" style={styles.heading}>
        {title}
      </Text>
      <TextInput
        accessibilityLabel="Search products"
        placeholder="Search phones, accessories..."
        placeholderTextColor={colors.muted}
        value={text}
        onChangeText={setText}
        onSubmitEditing={() => setQ(text.trim())}
        returnKeyType="search"
        style={styles.search}
      />
      <View style={styles.bar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={count ? `Filter and sort, ${count} active` : "Filter and sort"}
          onPress={() => setSheet(true)}
          style={styles.filterBtn}
        >
          <Text style={styles.filterText}>Filter &amp; sort</Text>
          {count ? (
            <View style={styles.badge} testID="filter-badge">
              <Text style={styles.badgeText}>{String(count)}</Text>
            </View>
          ) : null}
        </Pressable>
        {count ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Clear filters" onPress={() => setFilters(NO_FILTERS)} style={styles.clear}>
            <Text style={styles.clearText}>Clear</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );

  const empty = list.error ? (
    <ErrorRetry message={errorMessage(list.error)} onRetry={list.reload} />
  ) : list.items === null ? (
    <View style={styles.skeletons}>
      {Array.from({ length: cols * 2 }, (_, i) => i).map((i) => (
        <View key={i} style={cell}>
          <SkeletonCard />
        </View>
      ))}
    </View>
  ) : (
    <EmptyState title="No products found" hint="Try changing the search or filters." />
  );

  return (
    <>
      <FlatList
        data={items}
        key={cols}
        numColumns={cols}
        initialNumToRender={20}
        keyExtractor={(p) => String(p.id)}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        ListHeaderComponent={top}
        ListEmptyComponent={empty}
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
        renderItem={({ item }) => (
          <View style={cell}>
            <ProductCard product={item} onPress={() => router.push({ pathname: "/product/[slug]", params: { slug: item.slug } })} />
          </View>
        )}
        ListFooterComponent={
          list.items !== null && !list.error ? (
            <LoadMore
              shown={items.length}
              total={list.total}
              loading={list.loadingMore}
              error={list.moreError}
              onMore={list.loadMore}
              onRetry={list.loadMore}
            />
          ) : undefined
        }
      />
      <FilterSheet
        visible={sheet}
        value={filters}
        brands={brands.data ?? []}
        onClose={() => setSheet(false)}
        onApply={(f) => {
          setFilters(f);
          setSheet(false);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingBottom: spacing.xxl },
  heading: { fontSize: font.xl, fontWeight: "700", color: colors.ink, marginBottom: spacing.sm },
  search: {
    minHeight: 48,
    fontSize: font.md,
    color: colors.ink,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.bg,
  },
  bar: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginVertical: spacing.md },
  filterBtn: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.green700,
  },
  filterText: { fontSize: font.sm, fontWeight: "600", color: colors.green700 },
  badge: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.green700, alignItems: "center", justifyContent: "center", paddingHorizontal: 5 },
  badgeText: { color: colors.white, fontSize: font.xs, fontWeight: "700" },
  clear: { minHeight: 44, justifyContent: "center", paddingHorizontal: spacing.sm },
  clearText: { fontSize: font.sm, color: colors.muted, textDecorationLine: "underline" },
  skeletons: { flexDirection: "row", flexWrap: "wrap" },
});
