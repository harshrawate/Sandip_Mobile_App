import * as Linking from "expo-linking";
import { useLocalSearchParams } from "expo-router";
import * as Sharing from "expo-sharing";
import { useRef, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { Badge, notifyCatalogChanged, useVisitKey } from "../../../src/admin/catalogUi";
import { balanceDue, showDate } from "../../../src/admin/invoiceTypes";
import { useApi } from "../../../src/api/ApiProvider";
import type { Invoice } from "../../../src/api/types";
import { useAuth } from "../../../src/auth/AuthContext";
import { BackHeader } from "../../../src/components/BackHeader";
import { Button } from "../../../src/components/Button";
import { Card } from "../../../src/components/Card";
import { ErrorRetry } from "../../../src/components/ErrorRetry";
import { PageLoader } from "../../../src/components/Loader";
import { ScreenContainer } from "../../../src/components/ScreenContainer";
import { useFetch } from "../../../src/hooks/useFetch";
import { ApiError, errorMessage } from "../../../src/lib/errors";
import { formatINR } from "../../../src/lib/format";
import { phoneLinks } from "../../../src/lib/links";
import { colors, font, spacing } from "../../../src/theme";
import { ShopProfileProvider, useShopProfile } from "../../../src/shop/ShopProfileContext";

const m = (v: string) => formatINR(v, 2);

export default function InvoiceScreen() {
  const api = useApi();
  const { id } = useLocalSearchParams<{ id: string }>();
  const invoiceId = id && /^\d+$/.test(id) ? Number(id) : null;
  const visit = useVisitKey();
  const state = useFetch<Invoice>(async () => {
    if (invoiceId === null) throw new ApiError(404, "Invoice not found");
    return api.get<Invoice>(`/api/admin/invoices/${invoiceId}`);
  }, [api, invoiceId, visit]);

  return (
    <>
      <BackHeader title="Invoice" />
      {state.error ? (
        <ErrorRetry
          message={state.error instanceof ApiError && state.error.status === 404 ? "Invoice not found." : errorMessage(state.error, "Could not load the invoice.")}
          onRetry={state.reload}
        />
      ) : state.data === null ? (
        <PageLoader />
      ) : (
        <ShopProfileProvider>
          <InvoiceView key={`${state.data.id}-${visit}`} initial={state.data} />
        </ShopProfileProvider>
      )}
    </>
  );
}

function InvoiceView({ initial }: { initial: Invoice }) {
  const api = useApi();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const { profile } = useShopProfile();
  const [inv, setInv] = useState(initial);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [shareNote, setShareNote] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const pdfRef = useRef(false);
  const cancelRef = useRef(false);

  const cancelled = inv.status === "cancelled";
  const balance = balanceDue(inv.total, inv.amount_paid);
  const message = `Invoice ${inv.number} from ${profile.name}: total ${m(inv.total)}, paid ${m(inv.amount_paid)}, balance due ${m(balance)}. Thank you!`;

  async function sharePdf() {
    if (pdfRef.current) return;
    pdfRef.current = true;
    setPdfBusy(true);
    setError("");
    setShareNote("");
    try {
      const file = await api.download(`/api/admin/invoices/${inv.id}/pdf`);
      if (Platform.OS === "web") {
        // No share sheet in a browser: show the PDF in a new tab instead.
        (globalThis as unknown as { window?: { open: (u: string, t: string) => unknown } }).window?.open(file.uri, "_blank");
      } else if (!(await Sharing.isAvailableAsync())) {
        setShareNote("Sharing is not available on this device. You can send the invoice details on WhatsApp instead.");
      } else {
        try {
          await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", dialogTitle: inv.number, UTI: "com.adobe.pdf" });
        } catch {
          setShareNote("Could not share the PDF. You can send the invoice details on WhatsApp instead.");
        }
      }
    } catch (e) {
      setError(errorMessage(e, "Could not download the PDF. Check your connection and try again."));
    }
    pdfRef.current = false;
    setPdfBusy(false);
  }

  async function cancel() {
    if (cancelRef.current) return;
    cancelRef.current = true;
    setCancelling(true);
    setError("");
    try {
      setInv(await api.post<Invoice>(`/api/admin/invoices/${inv.id}/cancel`));
      setConfirming(false);
      setNotice("Invoice cancelled.");
      notifyCatalogChanged(); // dashboard totals and dues
    } catch (e) {
      setError(errorMessage(e, "Could not cancel the invoice."));
    }
    cancelRef.current = false;
    setCancelling(false);
  }

  return (
    <ScreenContainer>
      <Card style={styles.card}>
        {cancelled ? <Text style={styles.banner}>CANCELLED</Text> : null}
        <View style={styles.top}>
          <View style={styles.flex}>
            <Text accessibilityRole="header" style={styles.number}>
              {inv.number}
            </Text>
            <Text style={styles.sub}>{showDate(inv.date)}</Text>
          </View>
          <Badge label={cancelled ? "Cancelled" : "Active"} tone={cancelled ? "red" : "green"} />
        </View>
        <View>
          <Text style={styles.name}>{inv.customer_name}</Text>
          <Text style={styles.sub}>{inv.customer_phone}</Text>
          {inv.customer_address ? <Text style={styles.sub}>{inv.customer_address}</Text> : null}
        </View>
        <View style={styles.items}>
          {inv.items.map((i) => (
            <View key={i.id} style={styles.item}>
              <View style={styles.flex}>
                <Text style={styles.name}>{i.description}</Text>
                <Text style={styles.sub}>{`${i.quantity} x ${m(i.unit_price)}${Number(i.tax_rate) > 0 ? ` + ${Number(i.tax_rate)}% GST` : ""}`}</Text>
              </View>
              <Text style={styles.name}>{m(i.line_subtotal)}</Text>
            </View>
          ))}
        </View>
        <View style={styles.sums}>
          <Sum label="Subtotal" value={m(inv.subtotal)} />
          {Number(inv.tax_total) > 0 ? <Sum label="GST" value={m(inv.tax_total)} /> : null}
          {Number(inv.discount) > 0 ? <Sum label="Discount (after tax)" value={`-${m(inv.discount)}`} /> : null}
          <Sum label="Total" value={m(inv.total)} big />
          <Sum label="Paid" value={m(inv.amount_paid)} />
          {cancelled ? (
            <Text style={styles.sub}>This invoice is cancelled. Any dues it added were reversed.</Text>
          ) : (
            <>
              <Sum label="Balance due" value={m(balance)} bold />
              {Number(inv.dues_added) > 0 ? <Text style={styles.sub}>{`${m(inv.dues_added)} was added to the customer's dues.`}</Text> : null}
            </>
          )}
        </View>
      </Card>

      {error ? (
        <Text accessibilityRole="alert" style={styles.err}>
          {error}
        </Text>
      ) : null}
      {shareNote ? <Text accessibilityRole="alert" style={styles.warn}>{shareNote}</Text> : null}
      {notice ? <Text style={styles.ok}>{notice}</Text> : null}

      <View style={styles.actions}>
        <Button title="Download / Share PDF" busy={pdfBusy} onPress={sharePdf} />
        <Button
          title="Send on WhatsApp"
          variant="secondary"
          onPress={() => Linking.openURL(`${phoneLinks(inv.customer_phone).whatsapp}?text=${encodeURIComponent(message)}`).catch(() => setError("Could not open WhatsApp."))}
        />
        {isAdmin && !cancelled && !confirming ? <Button title="Cancel invoice" variant="danger" onPress={() => setConfirming(true)} /> : null}
      </View>

      {confirming ? (
        <Card style={styles.confirm}>
          <Text style={styles.name}>
            {`Cancel ${inv.number}? This cannot be undone. ${
              Number(inv.dues_added) > 0
                ? `It will reduce the customer's dues by ${m(inv.dues_added)}, the amount this invoice added (dues never go below 0).`
                : "It did not add anything to the customer's dues."
            }`}
          </Text>
          <View style={styles.row}>
            <View style={styles.flex}>
              <Button title="Keep invoice" variant="secondary" compact height={44} disabled={cancelling} onPress={() => setConfirming(false)} />
            </View>
            <View style={styles.flex}>
              <Button title="Yes, cancel invoice" variant="danger" compact height={44} busy={cancelling} onPress={cancel} />
            </View>
          </View>
        </Card>
      ) : null}
    </ScreenContainer>
  );
}

function Sum({ label, value, big, bold }: { label: string; value: string; big?: boolean; bold?: boolean }) {
  const s = big ? styles.big : bold ? styles.bold : styles.sumText;
  return (
    <View style={styles.sum}>
      <Text style={s}>{label}</Text>
      <Text style={s}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: spacing.md, marginBottom: spacing.lg },
  banner: { textAlign: "center", fontSize: font.lg, fontWeight: "800", letterSpacing: 2, color: colors.danger, borderWidth: 1, borderColor: colors.danger, borderRadius: 6, paddingVertical: spacing.sm },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: spacing.md },
  number: { fontSize: font.xl, fontWeight: "700", color: colors.green700 },
  name: { fontSize: font.md, fontWeight: "600", color: colors.ink },
  sub: { fontSize: font.sm, color: colors.muted },
  items: { gap: spacing.md, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md },
  item: { flexDirection: "row", justifyContent: "space-between", gap: spacing.md },
  sums: { gap: spacing.xs, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md },
  sum: { flexDirection: "row", justifyContent: "space-between", gap: spacing.md },
  sumText: { fontSize: font.md, color: colors.ink },
  big: { fontSize: font.lg, fontWeight: "700", color: colors.ink },
  bold: { fontSize: font.md, fontWeight: "600", color: colors.ink },
  err: { color: colors.danger, fontSize: font.sm, marginBottom: spacing.md },
  warn: { color: "#b45309", fontSize: font.sm, marginBottom: spacing.md },
  ok: { color: colors.green700, fontSize: font.sm, marginBottom: spacing.md },
  actions: { gap: spacing.md, marginBottom: spacing.lg },
  confirm: { gap: spacing.md, marginBottom: spacing.xl },
  row: { flexDirection: "row", gap: spacing.sm },
});
