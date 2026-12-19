import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useApi } from "../../../src/api/ApiProvider";
import type { Product } from "../../../src/api/types";
import { BackHeader } from "../../../src/components/BackHeader";
import { BookVisitSheet } from "../../../src/components/BookVisitSheet";
import { Button } from "../../../src/components/Button";
import { EmptyState } from "../../../src/components/EmptyState";
import { ErrorRetry } from "../../../src/components/ErrorRetry";
import { ImageGallery } from "../../../src/components/ImageGallery";
import { Pulse, useReduceMotion } from "../../../src/components/Loader";
import { StickyActionBar } from "../../../src/components/StickyActionBar";
import { useFetch } from "../../../src/hooks/useFetch";
import { ApiError, errorMessage } from "../../../src/lib/errors";
import { discountPercent, formatINR } from "../../../src/lib/format";
import { colors, font, radius, spacing } from "../../../src/theme";

function Skeleton() {
  const reduce = useReduceMotion();
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Loading product" style={styles.skel}>
      <View style={styles.galleryBox}>
        <Pulse reduce={reduce} style={{ width: "100%", aspectRatio: 1, borderRadius: radius.lg }} />
      </View>
      <Pulse reduce={reduce} style={{ height: 12, width: "25%" }} />
      <Pulse reduce={reduce} style={{ height: 22, width: "70%" }} />
      <Pulse reduce={reduce} style={{ height: 26, width: "35%" }} />
      <Pulse reduce={reduce} style={{ height: 80, width: "100%" }} />
    </View>
  );
}

export default function ProductScreen() {
  const { slug: raw } = useLocalSearchParams<{ slug?: string | string[] }>();
  const slug = Array.isArray(raw) ? raw[0] : raw;
  const api = useApi();
  const router = useRouter();
  const [booking, setBooking] = useState(false);
  const { data: p, loading, error, reload } = useFetch(
    () => api.get<Product>(`/api/products/${encodeURIComponent(slug ?? "")}`),
    [slug, api],
  );

  const notFound = error instanceof ApiError && error.status === 404;
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));

  let body;
  if (notFound) {
    body = (
      <View style={styles.center}>
        <EmptyState title="This product was not found" hint="It may have been removed." />
        <Button title="Go back" variant="secondary" onPress={goBack} />
      </View>
    );
  } else if (error) {
    body = <ErrorRetry message={errorMessage(error, "Could not load this product.")} onRetry={reload} />;
  } else if (!p || loading) {
    body = <Skeleton />;
  } else {
    body = <Details key={p.id} p={p} />;
  }

  return (
    <View style={styles.screen}>
      <BackHeader title={p?.name ?? "Product"} />
      {body}
      {p && !error && !loading ? (
        <>
          <StickyActionBar onBook={() => setBooking(true)} />
          <BookVisitSheet product={p} visible={booking} onClose={() => setBooking(false)} />
        </>
      ) : null}
    </View>
  );
}

function Details({ p }: { p: Product }) {
  const pct = discountPercent(p.price, p.mrp);
  const specs = Object.entries(p.specs ?? {});
  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.content}>
      <ImageGallery key={p.id} images={p.images} name={p.name} />
      <View style={styles.info}>
        <Text style={styles.brand}>{p.brand}</Text>
        <Text accessibilityRole="header" style={styles.name}>
          {p.name}
        </Text>
        <View style={styles.priceRow}>
          <Text style={styles.price}>{formatINR(p.price)}</Text>
          {pct > 0 && p.mrp ? (
            <>
              <Text style={styles.mrp}>{formatINR(p.mrp)}</Text>
              <Text style={styles.off}>{`${pct}% off`}</Text>
            </>
          ) : null}
        </View>
        {p.is_available ? (
          <Text style={styles.inStock}>In stock</Text>
        ) : (
          <Text style={styles.out}>Out of stock</Text>
        )}
      </View>
      {specs.length > 0 ? (
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.h2}>
            Specifications
          </Text>
          <View style={styles.specs}>
            {specs.map(([k, v], i) => (
              <View key={k} style={[styles.specRow, i > 0 && styles.specSep]}>
                <Text style={styles.specK}>{k}</Text>
                <Text style={styles.specV}>{typeof v === "object" ? JSON.stringify(v) : String(v)}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
      {p.description ? (
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.h2}>
            About this product
          </Text>
          <Text style={styles.desc}>{p.description}</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  fill: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md, padding: spacing.lg },
  skel: { padding: spacing.lg, gap: spacing.md },
  galleryBox: { width: "100%", maxWidth: 520, alignSelf: "center" },
  info: { marginTop: spacing.lg, gap: spacing.xs },
  brand: { fontSize: font.sm, color: colors.muted },
  name: { fontSize: font.xl, fontWeight: "700", color: colors.ink },
  priceRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: spacing.md },
  price: { fontSize: font.xxl, fontWeight: "700", color: colors.green700 },
  mrp: { fontSize: font.md, color: colors.muted, textDecorationLine: "line-through" },
  off: { fontSize: font.sm, fontWeight: "600", color: colors.green700 },
  inStock: { fontSize: font.sm, color: colors.green700 },
  out: { fontSize: font.sm, color: colors.danger, fontWeight: "600" },
  section: { marginTop: spacing.xl },
  h2: { fontSize: font.lg, fontWeight: "700", color: colors.ink, marginBottom: spacing.sm },
  specs: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md },
  specRow: { flexDirection: "row", gap: spacing.sm, padding: spacing.md },
  specSep: { borderTopWidth: 1, borderTopColor: colors.border },
  specK: { flex: 1, color: colors.muted, fontSize: font.sm },
  specV: { flex: 1, color: colors.ink, fontSize: font.sm },
  desc: { color: colors.ink, fontSize: font.md, lineHeight: 22 },
});
