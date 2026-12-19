import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, font, radius, spacing } from "../theme";
import { BottomSheet } from "./BottomSheet";
import { Button } from "./Button";
import { TextField } from "./TextField";

export type Sort = "newest" | "price_asc" | "price_desc";

export interface Filters {
  brand: string;
  min_price: string;
  max_price: string;
  sort: Sort;
}

export const NO_FILTERS: Filters = { brand: "", min_price: "", max_price: "", sort: "newest" };

/** Number of active filters (sort counts when not the default). */
export function activeFilterCount(f: Filters): number {
  return [f.brand, f.min_price, f.max_price].filter(Boolean).length + (f.sort !== "newest" ? 1 : 0);
}

const SORTS: { value: Sort; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
];

interface Props {
  visible: boolean;
  value: Filters;
  brands: string[];
  onApply: (f: Filters) => void;
  onClose: () => void;
}

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected, checked: selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipOn]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const digits = (s: string) => s.replace(/[^0-9]/g, "");

export function FilterSheet({ visible, value, brands, onApply, onClose }: Props) {
  const [f, setF] = useState<Filters>(value);
  useEffect(() => {
    if (visible) setF(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <Text accessibilityRole="header" style={styles.title}>
        Filters
      </Text>
      <Text style={styles.label}>Sort by</Text>
      <View style={styles.row} accessibilityRole="radiogroup">
        {SORTS.map((s) => (
          <Choice key={s.value} label={s.label} selected={f.sort === s.value} onPress={() => setF({ ...f, sort: s.value })} />
        ))}
      </View>
      <Text style={styles.label}>Brand</Text>
      <View style={styles.row} accessibilityRole="radiogroup">
        <Choice label="All brands" selected={f.brand === ""} onPress={() => setF({ ...f, brand: "" })} />
        {brands.map((b) => (
          <Choice key={b} label={b} selected={f.brand === b} onPress={() => setF({ ...f, brand: b })} />
        ))}
      </View>
      <View style={styles.prices}>
        <View style={styles.half}>
          <TextField label="Min price" keyboardType="number-pad" placeholder="0" value={f.min_price} onChangeText={(t) => setF({ ...f, min_price: digits(t) })} />
        </View>
        <View style={styles.half}>
          <TextField label="Max price" keyboardType="number-pad" placeholder="Any" value={f.max_price} onChangeText={(t) => setF({ ...f, max_price: digits(t) })} />
        </View>
      </View>
      <View style={styles.actions}>
        <View style={styles.half}>
          <Button title="Clear" variant="secondary" onPress={() => onApply(NO_FILTERS)} />
        </View>
        <View style={styles.half}>
          <Button title="Apply" onPress={() => onApply(f)} />
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: font.lg, fontWeight: "700", color: colors.ink, marginBottom: spacing.md },
  label: { fontSize: font.sm, fontWeight: "600", color: colors.ink, marginBottom: spacing.sm },
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginBottom: spacing.lg },
  chip: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  chipOn: { borderColor: colors.green700, backgroundColor: colors.green50 },
  chipText: { fontSize: font.sm, color: colors.ink },
  chipTextOn: { color: colors.green700, fontWeight: "600" },
  prices: { flexDirection: "row", gap: spacing.md },
  half: { flex: 1 },
  actions: { flexDirection: "row", gap: spacing.md, paddingTop: spacing.sm },
});
