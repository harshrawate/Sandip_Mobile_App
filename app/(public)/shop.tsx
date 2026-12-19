import { useLocalSearchParams } from "expo-router";
import { StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useApi } from "../../src/api/ApiProvider";
import type { OfferPublic } from "../../src/api/types";
import { OfferCarousel } from "../../src/components/OfferCarousel";
import { ProductListScreen } from "../../src/components/ProductListScreen";
import { useFetch } from "../../src/hooks/useFetch";
import { colors } from "../../src/theme";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default function Shop() {
  const api = useApi();
  const params = useLocalSearchParams<{ q?: string; featured?: string }>();
  const offers = useFetch(() => api.get<OfferPublic[]>("/api/offers"), [api]);
  const featured = one(params.featured) === "true";
  // A failed offers fetch hides the banner; the shop keeps working.
  const shown = offers.error ? [] : offers.data;
  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <ProductListScreen
        initialQ={one(params.q)}
        featured={featured}
        heading={featured ? "Featured products" : "All products"}
        header={<OfferCarousel offers={shown} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ safe: { flex: 1, backgroundColor: colors.bg } });
