import { useRouter } from "expo-router";
import * as Linking from "expo-linking";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useApi } from "../../src/api/ApiProvider";
import type { Category, Product } from "../../src/api/types";
import { Button } from "../../src/components/Button";
import { CategoryTile } from "../../src/components/CategoryTile";
import { DemoChip } from "../../src/components/DemoChip";
import { ErrorRetry } from "../../src/components/ErrorRetry";
import { SkeletonCard, SkeletonRows } from "../../src/components/Loader";
import { ProductCard } from "../../src/components/ProductCard";
import { useFetch } from "../../src/hooks/useFetch";
import { errorMessage } from "../../src/lib/errors";
import { useShopProfile } from "../../src/shop/ShopProfileContext";
import { colors, font, radius, spacing } from "../../src/theme";

const PRODUCT_W = 170;
const MAX_W = 1100;
const TILE_GAP = spacing.md;

function open(url: string) {
  Linking.openURL(url).catch(() => undefined);
}

export default function Home() {
  const router = useRouter();
  const api = useApi();
  const { profile, loading: profileLoading } = useShopProfile();
  const { width } = useWindowDimensions();
  const [q, setQ] = useState("");

  const cats = useFetch(() => api.get<Category[]>("/api/categories"), [api]);
  const featured = useFetch(() => api.get<Product[]>("/api/products", { featured: true, limit: 12 }), [api]);

  // ~2.4 tiles visible so the next one peeks in; snap to tile + gap.
  const tileW = Math.round(Math.min((Math.min(width, MAX_W) - spacing.lg * 2) * 0.42, 200));
  const bothFailed = !!cats.error && !!featured.error;
  const retryAll = () => {
    cats.reload();
    featured.reload();
  };

  const search = () => {
    const term = q.trim();
    router.push(term ? { pathname: "/shop", params: { q: term } } : { pathname: "/shop" });
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        {profileLoading ? (
          <View testID="name-skeleton" style={styles.nameSkeleton} />
        ) : (
          <Text style={styles.headerName} numberOfLines={1} accessibilityRole="header">
            {profile.name}
          </Text>
        )}
        <DemoChip />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View style={styles.hero} accessibilityLabel="Welcome">
          <View style={[styles.inner, styles.heroInner]}>
          {profileLoading ? (
            <View testID="hero-skeleton" style={styles.heroSkeleton} />
          ) : (
            <>
              <Text style={styles.heroTitle}>{`Welcome to ${profile.name}`}</Text>
              <Text style={styles.heroTag}>{profile.tagline}</Text>
            </>
          )}
          <TextInput
            accessibilityLabel="Search products"
            placeholder="Search phones, accessories..."
            placeholderTextColor={colors.muted}
            value={q}
            onChangeText={setQ}
            onSubmitEditing={search}
            returnKeyType="search"
            style={styles.search}
          />
          </View>
        </View>
        <View style={styles.inner}>

        {bothFailed ? (
          <ErrorRetry message={errorMessage(cats.error)} onRetry={retryAll} />
        ) : (
          <>
        <Text style={styles.h2}>Categories</Text>
        {cats.loading && !cats.data ? (
          <SkeletonRows count={2} />
        ) : cats.error ? (
          <ErrorRetry message={errorMessage(cats.error)} onRetry={cats.reload} />
        ) : cats.data && cats.data.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={tileW + TILE_GAP}
            decelerationRate="fast"
            contentContainerStyle={styles.hRow}
          >
            {cats.data.map((c) => (
              <CategoryTile
                key={c.id}
                name={c.name}
                width={tileW}
                onPress={() => router.push({ pathname: "/category/[slug]", params: { slug: c.slug } })}
              />
            ))}
          </ScrollView>
        ) : null}

        {featured.loading && !featured.data ? (
          <>
            <Text style={styles.h2}>Featured products</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hRow}>
              {[0, 1, 2].map((i) => (
                <View key={i} style={{ width: PRODUCT_W }}>
                  <SkeletonCard />
                </View>
              ))}
            </ScrollView>
          </>
        ) : featured.error ? (
          <>
            <Text style={styles.h2}>Featured products</Text>
            <ErrorRetry message={errorMessage(featured.error)} onRetry={featured.reload} />
          </>
        ) : featured.data && featured.data.length > 0 ? (
          <>
            <Text style={styles.h2}>Featured products</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={PRODUCT_W + TILE_GAP}
              decelerationRate="fast"
              contentContainerStyle={styles.hRow}
            >
              {featured.data.map((p) => (
                <View key={p.id} style={{ width: PRODUCT_W }}>
                  <ProductCard
                    product={p}
                    onPress={() => router.push({ pathname: "/product/[slug]", params: { slug: p.slug } })}
                  />
                </View>
              ))}
            </ScrollView>
          </>
        ) : null}
          </>
        )}

        <View style={styles.visit}>
          <Text style={styles.h2Plain}>Visit the shop</Text>
          <Text style={styles.line}>{profile.address}</Text>
          <Text style={styles.line}>{profile.hours}</Text>
          {profile.hasPhone ? <Text style={styles.line}>{profile.phoneDisplay}</Text> : null}
          <View style={styles.actions}>
            {profile.hasPhone ? (
              <View style={styles.action}>
                <Button title="Call" onPress={() => open(`tel:${profile.phone}`)} />
              </View>
            ) : null}
            {profile.hasWhatsapp ? (
              <View style={styles.action}>
                <Button title="WhatsApp" variant="secondary" onPress={() => open(`https://wa.me/${profile.whatsapp}`)} />
              </View>
            ) : null}
            <View style={styles.action}>
              <Button title="Map" variant="secondary" onPress={() => open(profile.mapUrl)} />
            </View>
          </View>
        </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerName: { flex: 1, fontSize: font.lg, fontWeight: "700", color: colors.green700 },
  inner: { width: "100%", maxWidth: MAX_W, alignSelf: "center" },
  heroInner: { gap: spacing.md },
  nameSkeleton: { height: 22, width: 160, borderRadius: radius.sm, backgroundColor: colors.border },
  heroSkeleton: { height: 64, borderRadius: radius.md, backgroundColor: colors.green600 },
  content: { paddingBottom: spacing.xxl },
  hero: { backgroundColor: colors.green700, padding: spacing.lg, paddingVertical: spacing.xl, gap: spacing.md },
  heroTitle: { fontSize: font.xxl, fontWeight: "700", color: colors.white },
  heroTag: { fontSize: font.md, color: colors.green50 },
  search: {
    minHeight: 48,
    backgroundColor: colors.white,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    fontSize: font.md,
    color: colors.ink,
  },
  h2: { fontSize: font.lg, fontWeight: "700", color: colors.ink, marginTop: spacing.xl, marginBottom: spacing.md, paddingHorizontal: spacing.lg },
  h2Plain: { fontSize: font.lg, fontWeight: "700", color: colors.ink },
  hRow: { paddingHorizontal: spacing.lg, gap: TILE_GAP },
  visit: {
    margin: spacing.lg,
    marginTop: spacing.xl,
    padding: spacing.lg,
    gap: spacing.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  line: { fontSize: font.sm, color: colors.ink },
  actions: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm },
  action: { flex: 1 },
});
