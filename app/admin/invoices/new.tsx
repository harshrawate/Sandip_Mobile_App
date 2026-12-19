import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { CustomerPicker } from "../../../src/admin/CustomerPicker";
import { notifyCatalogChanged, SwitchRow, useVisitKey } from "../../../src/admin/catalogUi";
import { formTotals, GST_RATES, invoiceBody, MAX_ITEMS, newRow, validateInvoice, type Row } from "../../../src/admin/invoiceTypes";
import { useApi } from "../../../src/api/ApiProvider";
import type { Customer, Invoice } from "../../../src/api/types";
import { BackHeader } from "../../../src/components/BackHeader";
import { Button } from "../../../src/components/Button";
import { Card } from "../../../src/components/Card";
import { ProductPicker } from "../../../src/components/ProductPicker";
import { ScreenContainer } from "../../../src/components/ScreenContainer";
import { TextField } from "../../../src/components/TextField";
import { errorMessage } from "../../../src/lib/errors";
import { formatINR, todayIST } from "../../../src/lib/format";
import { fromPaise } from "../../../src/lib/invoiceMath";
import { colors, font, radius, spacing } from "../../../src/theme";

const money = (p: bigint) => formatINR(fromPaise(p), 2);

export default function NewInvoice() {
  const visit = useVisitKey();
  return (
    <>
      <BackHeader title="New invoice" />
      <InvoiceForm key={visit} />
    </>
  );
}

function InvoiceForm() {
  const api = useApi();
  const router = useRouter();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [date, setDate] = useState(todayIST);
  const [rows, setRows] = useState<Row[]>([newRow(1)]);
  const [discount, setDiscount] = useState("");
  const [paid, setPaid] = useState("");
  const [addToDues, setAddToDues] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const nextKey = useRef(2);

  const t = formTotals(rows, discount, paid);
  const setRow = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const input = { customerId: customer?.id ?? null, date, rows, discount, paid, addToDues };

  async function submit() {
    if (submitting.current) return; // ref, not state: two taps in one frame must still post once
    const problem = validateInvoice(input);
    setError(problem);
    if (problem) return;
    submitting.current = true;
    setBusy(true);
    try {
      const inv = await api.post<Invoice>("/api/admin/invoices", invoiceBody(input));
      notifyCatalogChanged(); // dashboard "invoices this month" and dues
      router.replace(`/admin/invoices/${inv.id}`);
    } catch (e) {
      setError(errorMessage(e, "Could not create the invoice. Check your connection and try again."));
      submitting.current = false;
      setBusy(false);
    }
  }

  const line = (label: string, id: string, value: bigint, sign = "") => (
    <View style={styles.line}>
      <Text style={styles.lineLabel}>{label}</Text>
      <Text testID={id} style={styles.lineValue}>{`${sign}${money(value)}`}</Text>
    </View>
  );

  return (
    <ScreenContainer>
      <Text accessibilityRole="header" style={styles.h2}>
        Customer
      </Text>
      <CustomerPicker value={customer} onChange={setCustomer} />

      <TextField label="Date" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" autoCorrect={false} />

      <Text accessibilityRole="header" style={styles.h2}>
        Items
      </Text>
      {rows.map((r, idx) => {
        const n = idx + 1;
        return (
          <Card key={r.key} style={styles.item}>
            <ProductPicker
              label={`Pick product ${n}`}
              placeholder="Search a product (optional)"
              onPick={(p) => setRow(r.key, { description: p.name, unit_price: p.price.replace(/\.00$/, ""), fromProduct: true })}
            />
            <TextField label={`Description ${n}`} value={r.description} onChangeText={(v) => setRow(r.key, { description: v })} maxLength={200} />
            <View style={styles.pair}>
              <View style={styles.flex}>
                <TextField label={`Quantity ${n}`} value={r.quantity} onChangeText={(v) => setRow(r.key, { quantity: v })} keyboardType="number-pad" />
              </View>
              <View style={styles.flex}>
                <TextField
                  label={`Price (excl. GST) ${n}`}
                  value={r.unit_price}
                  onChangeText={(v) => setRow(r.key, { unit_price: v, fromProduct: false })}
                  keyboardType="decimal-pad"
                  placeholder="e.g. 500"
                />
              </View>
            </View>
            <Text style={styles.label}>GST</Text>
            <View style={styles.chips}>
              {GST_RATES.map((g) => (
                <Pressable
                  key={g}
                  accessibilityRole="button"
                  accessibilityLabel={`GST ${g}% for item ${n}`}
                  accessibilityState={{ selected: r.gst === g }}
                  onPress={() => setRow(r.key, { gst: g })}
                  style={[styles.chip, r.gst === g && styles.chipOn]}
                >
                  <Text style={[styles.chipText, r.gst === g && styles.chipTextOn]}>{`${g}%`}</Text>
                </Pressable>
              ))}
            </View>
            {r.fromProduct && r.gst !== "0" ? <Text style={styles.warn}>Catalog price may already include GST. Check the price before adding GST on top.</Text> : null}
            {rows.length > 1 ? <Button title="Remove" variant="secondary" height={44} accessibilityLabel={`Remove item ${n}`} onPress={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} /> : null}
          </Card>
        );
      })}
      <Button title="Add item" variant="secondary" disabled={rows.length >= MAX_ITEMS} onPress={() => setRows((rs) => [...rs, newRow(nextKey.current++)])} />

      <View style={styles.gap} />
      <TextField label="Discount" value={discount} onChangeText={setDiscount} keyboardType="decimal-pad" placeholder="0" />
      <TextField label="Amount paid" value={paid} onChangeText={setPaid} keyboardType="decimal-pad" placeholder="0" />

      <Card accessibilityLabel="Totals" style={styles.totals}>
        {line("Subtotal", "t-subtotal", t.subtotal)}
        {line("GST", "t-gst", t.tax)}
        {line("Discount (after tax)", "t-discount", t.discount, "-")}
        <View style={styles.line}>
          <Text style={styles.totalLabel}>Total</Text>
          <Text testID="t-total" style={styles.totalValue}>
            {money(t.total)}
          </Text>
        </View>
        {line("Paid", "t-paid", t.paid)}
        <View style={styles.line}>
          <Text style={styles.lineLabelBold}>Balance due</Text>
          <Text testID="t-balance" style={styles.lineValueBold}>
            {money(t.balance)}
          </Text>
        </View>
      </Card>
      {t.overDiscount ? (
        <Text accessibilityRole="alert" style={styles.err}>
          Discount is more than the subtotal plus GST.
        </Text>
      ) : null}

      <SwitchRow label="Add unpaid balance to customer's dues" value={addToDues} onChange={setAddToDues} />
      {t.balance > 0n ? (
        <Text style={styles.hint}>
          {addToDues ? `${money(t.balance)} will be added to the customer's dues.` : `${money(t.balance)} will be added to the customer's dues only if you switch on the option above.`}
        </Text>
      ) : null}

      {error ? (
        <Text accessibilityRole="alert" style={styles.err}>
          {error}
        </Text>
      ) : null}
      <View style={styles.save}>
        <Button title="Create invoice" busy={busy} onPress={submit} />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  h2: { fontSize: font.lg, fontWeight: "700", color: colors.green700, marginBottom: spacing.sm, marginTop: spacing.sm },
  flex: { flex: 1 },
  pair: { flexDirection: "row", gap: spacing.sm },
  item: { marginBottom: spacing.md, gap: spacing.xs },
  label: { fontSize: font.sm, fontWeight: "600", color: colors.ink, marginBottom: spacing.xs },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginBottom: spacing.sm },
  chip: { minHeight: 44, minWidth: 52, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  chipOn: { backgroundColor: colors.green700, borderColor: colors.green700 },
  chipText: { fontSize: font.sm, fontWeight: "600", color: colors.ink },
  chipTextOn: { color: colors.white },
  warn: { fontSize: font.sm, color: "#b45309", marginBottom: spacing.sm },
  gap: { height: spacing.lg },
  totals: { gap: spacing.xs, backgroundColor: colors.surface, marginBottom: spacing.md },
  line: { flexDirection: "row", justifyContent: "space-between", gap: spacing.md },
  lineLabel: { fontSize: font.md, color: colors.ink },
  lineValue: { fontSize: font.md, color: colors.ink },
  lineLabelBold: { fontSize: font.md, fontWeight: "600", color: colors.ink },
  lineValueBold: { fontSize: font.md, fontWeight: "600", color: colors.ink },
  totalLabel: { fontSize: font.lg, fontWeight: "700", color: colors.ink },
  totalValue: { fontSize: font.lg, fontWeight: "700", color: colors.ink },
  hint: { fontSize: font.sm, color: colors.muted, marginBottom: spacing.md },
  err: { color: colors.danger, fontSize: font.sm, marginBottom: spacing.md },
  save: { marginTop: spacing.sm, marginBottom: spacing.xl },
});
