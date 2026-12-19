import { useLocalSearchParams } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useApi } from "../../../src/api/ApiProvider";
import type { Category } from "../../../src/api/types";
import { BackHeader } from "../../../src/components/BackHeader";
import { ProductListScreen } from "../../../src/components/ProductListScreen";
import { useFetch } from "../../../src/hooks/useFetch";
import { colors } from "../../../src/theme";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default function CategoryScreen() {
  const api = useApi();
  const params = useLocalSearchParams<{ slug?: string; q?: string; featured?: string }>();
  const slug = one(params.slug);
  const cats = useFetch(() => api.get<Category[]>("/api/categories"), [api]);
  const name = cats.data?.find((c) => c.slug === slug)?.name ?? "Products";
  return (
    <View style={styles.c}>
      <BackHeader title={name} />
      <ProductListScreen category={slug} initialQ={one(params.q)} featured={one(params.featured) === "true"} heading={name} />
    </View>
  );
}

const styles = StyleSheet.create({ c: { flex: 1, backgroundColor: colors.bg } });
