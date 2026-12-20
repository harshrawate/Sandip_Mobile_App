import { useRouter } from "expo-router";
import * as Linking from "expo-linking";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useApi } from "../../src/api/ApiProvider";
import type { Category, Product } from "../../src/api/types";
import { BookVisitSheet } from "../../src/components/BookVisitSheet";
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

const MAX_W = 1100;
const GAP = spacing.md;
const NARROW = 420;
const HERO_TAG = "Mobiles, accessories & home appliances — see them in person";

// Same emoji per category slug as the website.
const CAT_ICONS: Record<string, string> = { mobiles: "📱", accessories: "🎧", "home-appliances": "🧺" };
const catIcon = (slug: string) => CAT_ICONS[slug] ?? "🛍️";

function open(url: string) {
  Linking.openURL(url).catch(() => undefined);
}

export default function Home() {
  const router = useRouter();
  const api = useApi();
  const { profile, loading: profileLoading } = useShopProfile();
  const { width } = useWindowDimensions();
  const [q, setQ] = useState("");
  const [booking, setBooking] = useState(false);

  const cats = useFetch(() => api.get<Category[]>("/api/categories"), [api]);
  const featured = useFetch(() => api.get<Product[]>("/api/products", { featured: true, limit: 12 }), [api]);

  const inner = Math.min(width, MAX_W) - spacing.lg * 2;
  const tileW = Math.floor((inner - GAP * 2) / 3);
  const cardW = Math.floor((inner - GAP) / 2);
  const narrow = width < NARROW;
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
                <Text style={styles.heroTitle} accessibilityRole="header">{`Welcome to ${profile.name}`}</Text>
                <Text style={styles.heroTag}>{HERO_TAG}</Text>
              </>
            )}
            <View style={styles.heroButtons}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Shop now"
                onPress={() => router.push({ pathname: "/shop" })}
                style={({ pressed }) => [styles.heroBtn, styles.heroBtnSolid, pressed && styles.pressed]}
              >
                <Text style={styles.heroBtnSolidText} numberOfLines={1}>Shop now</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Book shop visit"
                onPress={() => setBooking(true)}
                style={({ pressed }) => [styles.heroBtn, styles.heroBtnOutline, pressed && styles.pressed]}
              >
                <Text style={styles.heroBtnOutlineText} numberOfLines={1}>Book shop visit</Text>
              </Pressable>
            </View>
          </View>
        </View>
        <View style={styles.inner}>
          <View style={styles.searchRow} accessibilityRole="search">
            <TextInput
              accessibilityLabel="Search products"
              placeholder="Search products"
              placeholderTextColor={colors.muted}
              value={q}
              onChangeText={setQ}
              onSubmitEditing={search}
              returnKeyType="search"
              style={styles.search}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Search"
              onPress={search}
              style={({ pressed }) => [styles.searchBtn, pressed && styles.pressed]}
            >
              <Text style={styles.searchBtnText}>Search</Text>
            </Pressable>
          </View>

          {bothFailed ? (
            <ErrorRetry message={errorMessage(cats.error)} onRetry={retryAll} />
          ) : (
            <>
              <Text style={styles.h2}>Shop by category</Text>
              {cats.loading && !cats.data ? (
                <View style={styles.grid}>
                  {[0, 1, 2].map((i) => (
                    <View key={i} style={[styles.tileSkeleton, { width: tileW }]} />
                  ))}
                </View>
              ) : cats.error ? (
                <ErrorRetry message={errorMessage(cats.error)} onRetry={cats.reload} />
              ) : cats.data && cats.data.length > 0 ? (
                <View style={styles.grid}>
                  {cats.data.map((c) => (
                    <CategoryTile
                      key={c.id}
                      name={c.name}
                      icon={catIcon(c.slug)}
                      width={tileW}
                      onPress={() => router.push({ pathname: "/category/[slug]", params: { slug: c.slug } })}
                    />
                  ))}
                </View>
              ) : null}

              {featured.loading && !featured.data ? (
                <>
                  <Text style={styles.h2}>Featured</Text>
                  <View style={styles.grid}>
                    {[0, 1, 2, 3].map((i) => (
                      <View key={i} style={{ width: cardW }}>
                        <SkeletonCard />
                      </View>
                    ))}
                  </View>
                </>
              ) : featured.error ? (
                <>
                  <Text style={styles.h2}>Featured</Text>
                  <ErrorRetry message={errorMessage(featured.error)} onRetry={featured.reload} />
                </>
              ) : featured.data && featured.data.length > 0 ? (
                <>
                  <Text style={styles.h2}>Featured</Text>
                  <View style={styles.grid}>
                    {featured.data.map((p) => (
                      <View key={p.id} style={{ width: cardW }}>
                        <ProductCard
                          product={p}
                          onPress={() => router.push({ pathname: "/product/[slug]", params: { slug: p.slug } })}
                        />
                      </View>
                    ))}
                  </View>
                </>
              ) : null}
            </>
          )}

          <View style={styles.visit}>
            <Text style={styles.h2Plain}>Visit the shop</Text>
            <Text style={styles.line}>{profile.address}</Text>
            <Text style={styles.line}>{profile.hours}</Text>
            {profile.hasPhone ? <Text style={styles.line}>{profile.phoneDisplay}</Text> : null}
            {/* Stack on narrow phones so no label ever wraps mid-word. */}
            <View style={[styles.actions, narrow && styles.actionsNarrow]}>
              {profile.hasPhone ? (
                <View style={narrow ? styles.actionFull : styles.action}>
                  <Button title="Call" numberOfLines={1} onPress={() => open(`tel:${profile.phone}`)} />
                </View>
              ) : null}
              {profile.hasWhatsapp ? (
                <View style={narrow ? styles.actionFull : styles.action}>
                  <Button title="WhatsApp" variant="secondary" numberOfLines={1} onPress={() => open(`https://wa.me/${profile.whatsapp}`)} />
                </View>
              ) : null}
              <View style={narrow ? styles.actionFull : styles.action}>
                <Button title="Map" variant="secondary" numberOfLines={1} onPress={() => open(profile.mapUrl)} />
              </View>
            </View>
          </View>
        </View>
      </ScrollView>
      <BookVisitSheet visible={booking} onClose={() => setBooking(false)} />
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
  hero: { backgroundColor: colors.green700, paddingHorizontal: spacing.lg, paddingVertical: 40 },
  heroTitle: { fontSize: 24, lineHeight: 32, fontWeight: "700", color: colors.white },
  heroTag: { fontSize: font.md, lineHeight: 24, color: colors.green50 },
  heroButtons: { flexDirection: "row", flexWrap: "wrap", gap: GAP, marginTop: spacing.sm },
  heroBtn: { minHeight: 44, minWidth: 44, paddingHorizontal: spacing.xl, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  heroBtnSolid: { backgroundColor: colors.white },
  heroBtnSolidText: { fontSize: font.md, fontWeight: "600", color: "#166534" },
  heroBtnOutline: { borderWidth: 1, borderColor: colors.white },
  heroBtnOutlineText: { fontSize: font.md, fontWeight: "600", color: colors.white },
  pressed: { opacity: 0.85 },
  searchRow: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, marginTop: spacing.lg },
  search: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: "#d1d5db",
    paddingHorizontal: spacing.md,
    fontSize: font.md,
    color: colors.ink,
  },
  searchBtn: { minHeight: 44, minWidth: 44, paddingHorizontal: spacing.lg, borderRadius: radius.md, backgroundColor: colors.green600, alignItems: "center", justifyContent: "center" },
  searchBtnText: { fontSize: font.md, fontWeight: "500", color: colors.white },
  h2: { fontSize: font.lg, fontWeight: "700", color: colors.ink, marginTop: spacing.xl, marginBottom: spacing.sm, paddingHorizontal: spacing.lg },
  h2Plain: { fontSize: font.lg, fontWeight: "700", color: colors.ink },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP, paddingHorizontal: spacing.lg },
  tileSkeleton: { height: 96, borderRadius: radius.md, backgroundColor: colors.border },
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
  actionsNarrow: { flexDirection: "column" },
  action: { flex: 1, minWidth: 0 },
  actionFull: { width: "100%" },
});
