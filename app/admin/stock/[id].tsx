import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { findById, notifyCatalogChanged, useVisitKey } from "../../../src/admin/catalogUi";
import { useApi } from "../../../src/api/ApiProvider";
import type { StockEntry } from "../../../src/api/types";
import { useAuth } from "../../../src/auth/AuthContext";
import { BackHeader } from "../../../src/components/BackHeader";
import { Button } from "../../../src/components/Button";
import { EmptyState } from "../../../src/components/EmptyState";
import { ErrorRetry } from "../../../src/components/ErrorRetry";
import { PageLoader } from "../../../src/components/Loader";
import { ProductPicker } from "../../../src/components/ProductPicker";
import { ScreenContainer } from "../../../src/components/ScreenContainer";
import { TextField } from "../../../src/components/TextField";
import { useFetch } from "../../../src/hooks/useFetch";
import { errorMessage } from "../../../src/lib/errors";
import { todayIST } from "../../../src/lib/format";
import { isIsoDate, isMoney } from "../../../src/lib/validators";
import { colors, font, radius, spacing } from "../../../src/theme";

export default function StockEntryScreen() {
  const api = useApi();
  const { user } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const existingId = id && id !== "new" && /^\d+$/.test(id) ? Number(id) : null;
  const isAdmin = user?.role === "admin";
  const visit = useVisitKey();
  const state = useFetch<{ entry: StockEntry | null }>(async () => ({
    entry: existingId === null || !isAdmin ? null : await findById<StockEntry>(api, "/api/admin/stock", existingId),
  }), [api, existingId, isAdmin, visit]);

  return (
    <>
      <BackHeader title={existingId === null ? "Add stock entry" : "Edit stock entry"} />
      {existingId !== null && !isAdmin ? (
        <EmptyState title="Only the owner can edit stock entries." />
      ) : state.error ? (
        <ErrorRetry message={errorMessage(state.error, "Could not load the entry.")} onRetry={state.reload} />
      ) : state.data === null ? (
        <PageLoader />
      ) : (
        <EntryForm key={`${existingId ?? "new"}-${visit}`} existingId={existingId} initial={state.data.entry} />
      )}
    </>
  );
}

function EntryForm({ existingId, initial }: { existingId: number | null; initial: StockEntry | null }) {
  const api = useApi();
  const router = useRouter();
  // What the server holds now; edits are diffed against it so only changed fields are sent.
  const base = useRef<StockEntry | null>(initial);
  // Set after the first successful create: every later Save is a PATCH, so a retry never makes a second entry.
  const savedId = useRef<number | null>(existingId);

  const [date, setDate] = useState(initial?.entry_date ?? todayIST());
  const [item, setItem] = useState(initial?.item_name ?? "");
  const [productId, setProductId] = useState<number | null>(initial?.product_id ?? null);
  const [productName, setProductName] = useState(initial?.product_id ? `Product #${initial.product_id}` : "");
  const [qty, setQty] = useState(initial ? String(initial.quantity) : "");
  const [cost, setCost] = useState(initial?.unit_cost ?? "");
  const [supplier, setSupplier] = useState(initial?.supplier ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  function validate(): Record<string, string> {
    const e: Record<string, string> = {};
    if (!isIsoDate(date.trim())) e.date = "Enter a real date like 2026-12-19.";
    if (!item.trim()) e.item = "Enter the item name.";
    else if (item.trim().length > 200) e.item = "Item name can be at most 200 characters.";
    const q = qty.trim();
    if (!/^\d+$/.test(q) || Number(q) < 1 || Number(q) > 1_000_000) e.qty = "Quantity must be a whole number from 1 to 1,000,000.";
    if (!isMoney(cost)) e.cost = "Unit cost must be an amount like 250 or 250.50.";
    if (supplier.trim().length > 200) e.supplier = "Supplier can be at most 200 characters.";
    return e;
  }

  async function save() {
    if (busy) return;
    const e = validate();
    setErrors(e);
    setMessage("");
    if (Object.keys(e).length) return;
    setBusy(true);
    const full = {
      entry_date: date.trim(),
      item_name: item.trim(),
      product_id: productId,
      quantity: Number(qty.trim()),
      unit_cost: cost.trim(),
      supplier: supplier.trim(),
      note: note.trim(),
    };
    try {
      if (savedId.current === null) {
        const created = await api.post<StockEntry>("/api/admin/stock", full);
        savedId.current = created.id;
        base.current = created;
      } else {
        const b = base.current as StockEntry;
        const changed: Record<string, unknown> = {};
        if (full.entry_date !== b.entry_date) changed.entry_date = full.entry_date;
        if (full.item_name !== b.item_name) changed.item_name = full.item_name;
        if (full.product_id !== b.product_id) changed.product_id = full.product_id;
        if (full.quantity !== b.quantity) changed.quantity = full.quantity;
        if (Number(full.unit_cost) !== Number(b.unit_cost)) changed.unit_cost = full.unit_cost;
        if (full.supplier !== b.supplier) changed.supplier = full.supplier;
        if (full.note !== b.note) changed.note = full.note;
        if (Object.keys(changed).length) base.current = await api.patch<StockEntry>(`/api/admin/stock/${savedId.current}`, changed);
      }
      notifyCatalogChanged();
      router.back();
    } catch (err) {
      setMessage(errorMessage(err, "Could not save the entry. Check your connection and try again."));
      setBusy(false);
    }
  }

  return (
    <ScreenContainer>
      <TextField label="Date received" value={date} onChangeText={setDate} error={errors.date} placeholder="YYYY-MM-DD" autoCorrect={false} />
      <TextField label="Item name" value={item} onChangeText={setItem} error={errors.item} maxLength={200} />
      {productId !== null ? (
        <View style={styles.linkWrap}>
          <Text style={styles.linkLabel}>Linked product (optional)</Text>
          <View style={styles.linkRow}>
            <Text testID="linked-product" style={styles.linked} numberOfLines={1}>
              {productName}
            </Text>
            <Button
              title="Clear"
              variant="secondary"
              compact
              height={44}
              accessibilityLabel="Clear linked product"
              onPress={() => {
                setProductId(null);
                setProductName("");
              }}
            />
          </View>
        </View>
      ) : (
        <ProductPicker
          label="Linked product (optional)"
          placeholder="Search a product to link"
          onPick={(p) => {
            setProductId(p.id);
            setProductName(p.name);
            setItem((cur) => (cur.trim() ? cur : p.name.slice(0, 200)));
          }}
        />
      )}
      <TextField label="Quantity" value={qty} onChangeText={setQty} error={errors.qty} keyboardType="number-pad" />
      <TextField label="Unit cost" value={cost} onChangeText={setCost} error={errors.cost} keyboardType="decimal-pad" placeholder="Cost of one piece, e.g. 250" />
      <TextField label="Supplier" value={supplier} onChangeText={setSupplier} error={errors.supplier} maxLength={200} />
      <TextField label="Note" value={note} onChangeText={setNote} multiline style={styles.multiline} textAlignVertical="top" />
      {message ? (
        <Text accessibilityRole="alert" style={styles.err}>
          {message}
        </Text>
      ) : null}
      <View style={styles.save}>
        <Button title="Save" busy={busy} onPress={save} />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  multiline: { minHeight: 80, paddingTop: spacing.md },
  err: { color: colors.danger, fontSize: font.sm, marginBottom: spacing.md },
  save: { marginTop: spacing.sm, marginBottom: spacing.xl },
  linkWrap: { marginBottom: spacing.lg },
  linkLabel: { fontSize: font.sm, fontWeight: "600", color: colors.ink, marginBottom: spacing.xs },
  linkRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  linked: { flex: 1, fontSize: font.md, color: colors.ink, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, backgroundColor: colors.surface },
});
