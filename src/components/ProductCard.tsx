import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { resolveMediaUrl } from "../api/client";
import type { Product } from "../api/types";
import { discountPercent, formatINR } from "../lib/format";
import { colors, font, radius, spacing } from "../theme";

const PLACEHOLDER_BLURHASH = "L5H2EC=PM+yV0g-mq.wG9c010J}I";

export function ProductCard({ product, onPress }: { product: Product; onPress: () => void }) {
  const uri = resolveMediaUrl(product.images[0]?.url);
  const pct = discountPercent(product.price, product.mrp);
  const label = [
    product.name,
    formatINR(product.price),
    pct > 0 && product.mrp ? `${pct}% off` : null,
    product.is_available ? null : "out of stock",
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      {uri ? (
        <Image
          source={{ uri }}
          placeholder={{ blurhash: PLACEHOLDER_BLURHASH }}
          contentFit="contain"
          transition={150}
          style={styles.image}
          accessible={false}
        />
      ) : (
        <View style={[styles.image, styles.noPhoto]}>
          <Text style={styles.noPhotoText}>No photo</Text>
        </View>
      )}
      <View style={styles.body}>
        <Text style={styles.brand}>{product.brand}</Text>
        <Text style={styles.name} numberOfLines={2}>
          {product.name}
        </Text>
        <View style={styles.priceRow}>
          <Text style={styles.price}>{formatINR(product.price)}</Text>
          {pct > 0 && product.mrp ? (
            <>
              <Text style={styles.mrp}>{formatINR(product.mrp)}</Text>
              <Text style={styles.off}>{`${pct}% off`}</Text>
            </>
          ) : null}
        </View>
        {!product.is_available ? <Text style={styles.out}>Out of stock</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    overflow: "hidden",
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  pressed: { opacity: 0.85 },
  image: { width: "100%", aspectRatio: 1, backgroundColor: colors.surface },
  noPhoto: { alignItems: "center", justifyContent: "center" },
  noPhotoText: { fontSize: font.sm, color: colors.muted },
  body: { padding: spacing.md, gap: spacing.xs },
  brand: { fontSize: font.xs, color: colors.muted },
  name: { fontSize: font.sm, fontWeight: "500", color: colors.ink },
  priceRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: spacing.sm },
  price: { fontSize: font.md, fontWeight: "700", color: colors.green700 },
  mrp: { fontSize: font.xs, color: colors.muted, textDecorationLine: "line-through" },
  off: { fontSize: font.xs, fontWeight: "600", color: colors.green700 },
  out: { fontSize: font.xs, color: colors.danger },
});
