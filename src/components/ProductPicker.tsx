import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useApi } from "../api/ApiProvider";
import { colors, font, radius, spacing } from "../theme";
import { InlineLoader } from "./Loader";
import { TextField } from "./TextField";

export interface ProductHit {
  id: number;
  name: string;
  price: string;
}

const LIMIT = 10;
export const PICKER_DEBOUNCE_MS = 250;

/**
 * Search-as-you-type product picker for admin forms. Waits 250ms after the last keystroke, shows at most 10
 * matches, ignores any response that is not for the latest search, and clears itself after a pick.
 */
export function ProductPicker({ label, placeholder = "Search a product", onPick }: { label: string; placeholder?: string; onPick: (p: ProductHit) => void }) {
  const api = useApi();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ProductHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const term = q.trim();
    setFailed(false);
    if (!term) {
      setHits([]);
      setLoading(false);
      return;
    }
    let cancelled = false; // set when a newer search (or unmount) supersedes this one
    setLoading(true);
    const t = setTimeout(() => {
      api.get<ProductHit[]>("/api/admin/products", { q: term, limit: LIMIT }).then(
        (list) => {
          if (cancelled) return;
          setHits(Array.isArray(list) ? list : []);
          setLoading(false);
        },
        () => {
          if (cancelled) return;
          setHits([]);
          setFailed(true);
          setLoading(false);
        },
      );
    }, PICKER_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, api]);

  return (
    <View>
      <TextField label={label} value={q} onChangeText={setQ} placeholder={placeholder} returnKeyType="search" autoCorrect={false} />
      {loading ? <InlineLoader label="Searching products" /> : null}
      {failed ? (
        <Text accessibilityRole="alert" style={styles.err}>
          Could not search products.
        </Text>
      ) : null}
      {!loading && !failed && q.trim() && hits.length === 0 ? <Text style={styles.muted}>No products found.</Text> : null}
      {hits.length > 0 ? (
        <View accessibilityLabel={`${label} results`} style={styles.list}>
          {hits.map((p) => (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              accessibilityLabel={`Link ${p.name}`}
              style={styles.hit}
              onPress={() => {
                onPick(p);
                setQ("");
                setHits([]);
              }}
            >
              <Text style={styles.hitText}>{p.name}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  err: { color: colors.danger, fontSize: font.sm, marginBottom: spacing.sm },
  muted: { color: colors.muted, fontSize: font.sm, marginBottom: spacing.sm },
  list: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, marginBottom: spacing.lg, overflow: "hidden" },
  hit: { minHeight: 44, justifyContent: "center", paddingHorizontal: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  hitText: { fontSize: font.md, color: colors.ink },
});
