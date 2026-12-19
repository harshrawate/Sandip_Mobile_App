import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { findById, notifyCatalogChanged, PRICE_HELP, useVisitKey } from "../../../src/admin/catalogUi";
import { useApi } from "../../../src/api/ApiProvider";
import type { Customer } from "../../../src/api/types";
import { BackHeader } from "../../../src/components/BackHeader";
import { Button } from "../../../src/components/Button";
import { ErrorRetry } from "../../../src/components/ErrorRetry";
import { PageLoader } from "../../../src/components/Loader";
import { ScreenContainer } from "../../../src/components/ScreenContainer";
import { TextField } from "../../../src/components/TextField";
import { useFetch } from "../../../src/hooks/useFetch";
import { errorMessage } from "../../../src/lib/errors";
import { formatINR, normalizePhone } from "../../../src/lib/format";
import { isMoney } from "../../../src/lib/validators";
import { colors, font, spacing } from "../../../src/theme";

export default function CustomerScreen() {
  const api = useApi();
  const { id } = useLocalSearchParams<{ id: string }>();
  const existingId = id && id !== "new" && /^\d+$/.test(id) ? Number(id) : null;
  const visit = useVisitKey();
  const state = useFetch<{ customer: Customer | null }>(async () => ({
    customer: existingId === null ? null : await findById<Customer>(api, "/api/admin/customers", existingId),
  }), [api, existingId, visit]);

  return (
    <>
      <BackHeader title={existingId === null ? "Add customer" : "Edit customer"} />
      {state.error ? (
        <ErrorRetry message={errorMessage(state.error, "Could not load the customer.")} onRetry={state.reload} />
      ) : state.data === null ? (
        <PageLoader />
      ) : (
        <CustomerForm key={`${existingId ?? "new"}-${visit}`} existingId={existingId} initial={state.data.customer} />
      )}
    </>
  );
}

function CustomerForm({ existingId, initial }: { existingId: number | null; initial: Customer | null }) {
  const api = useApi();
  const router = useRouter();
  // What the server holds now; edits are diffed against it so only changed fields are sent.
  const base = useRef<Customer | null>(initial);
  // Set after the first successful create: every later Save is a PATCH, so a retry never makes a second customer.
  const savedId = useRef<number | null>(existingId);

  const [name, setName] = useState(initial?.name ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [address, setAddress] = useState(initial?.address ?? "");
  const [dues, setDues] = useState(initial?.dues ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const [serverDues, setServerDues] = useState(initial?.dues ?? "0.00");
  const [amount, setAmount] = useState("");
  const [payError, setPayError] = useState("");
  const [payNote, setPayNote] = useState("");
  const [payBusy, setPayBusy] = useState(false);

  function validate(): Record<string, string> {
    const e: Record<string, string> = {};
    if (!name.trim()) e.name = "Enter the customer's name.";
    else if (name.trim().length > 100) e.name = "Name can be at most 100 characters.";
    if (!normalizePhone(phone)) e.phone = "Enter a valid 10-digit mobile number (starting 6-9).";
    if (dues.trim() && !isMoney(dues)) e.dues = PRICE_HELP;
    return e;
  }

  async function save() {
    if (busy) return;
    const e = validate();
    setErrors(e);
    setMessage("");
    if (Object.keys(e).length) return;
    setBusy(true);
    const full = { name: name.trim(), phone: normalizePhone(phone) as string, address: address.trim(), dues: dues.trim() || "0", note: note.trim() };
    try {
      if (savedId.current === null) {
        const created = await api.post<Customer>("/api/admin/customers", full);
        savedId.current = created.id;
        base.current = created;
      } else {
        const b = base.current as Customer;
        const changed: Record<string, string> = {};
        if (full.name !== b.name) changed.name = full.name;
        if (full.phone !== b.phone) changed.phone = full.phone;
        if (full.address !== b.address) changed.address = full.address;
        if (Number(full.dues) !== Number(b.dues)) changed.dues = full.dues;
        if (full.note !== b.note) changed.note = full.note;
        if (Object.keys(changed).length) base.current = await api.patch<Customer>(`/api/admin/customers/${savedId.current}`, changed);
      }
      notifyCatalogChanged();
      router.back();
    } catch (err) {
      setMessage(errorMessage(err, "Could not save. Check your connection and try again."));
      setBusy(false);
    }
  }

  async function receivePayment() {
    if (payBusy) return;
    setPayError("");
    setPayNote("");
    if (!isMoney(amount) || Number(amount) <= 0) {
      setPayError("Enter the amount received, like 500 or 250.50.");
      return;
    }
    // More than is owed just clears the dues (the server rejects an overpayment).
    const owed = Number(serverDues);
    const pay = Math.min(Number(amount), owed).toFixed(2);
    setPayBusy(true);
    try {
      const c = await api.post<Customer>(`/api/admin/customers/${savedId.current}/payment`, { amount: pay });
      base.current = c;
      setServerDues(c.dues);
      setDues(c.dues);
      setAmount("");
      setPayNote(Number(amount) > owed ? `Payment recorded. Dues cleared (${formatINR(pay, 2)} counted).` : `Payment recorded. Dues now ${formatINR(c.dues, 2)}.`);
      notifyCatalogChanged();
    } catch (err) {
      setPayError(errorMessage(err, "Could not record the payment."));
      // Dues changed elsewhere (422 "more than the dues"): pick up the current figure so a retry is not stuck.
      try {
        const fresh = await findById<Customer>(api, "/api/admin/customers", savedId.current as number);
        base.current = fresh;
        setServerDues(fresh.dues);
      } catch {
        /* keep the old figure */
      }
    }
    setPayBusy(false);
  }

  return (
    <ScreenContainer>
      <TextField label="Name" value={name} onChangeText={setName} error={errors.name} maxLength={100} />
      <TextField label="Phone" value={phone} onChangeText={setPhone} error={errors.phone} keyboardType="phone-pad" placeholder="10-digit mobile number" />
      <TextField label="Address" value={address} onChangeText={setAddress} multiline style={styles.multiline} textAlignVertical="top" />
      <TextField label="Dues" value={dues} onChangeText={setDues} error={errors.dues} keyboardType="decimal-pad" placeholder="Amount owed, e.g. 1500" />
      <TextField label="Note" value={note} onChangeText={setNote} multiline style={styles.multiline} textAlignVertical="top" />
      {message ? (
        <Text accessibilityRole="alert" style={styles.err}>
          {message}
        </Text>
      ) : null}
      <View style={styles.save}>
        <Button title="Save" busy={busy} onPress={save} />
      </View>
      {existingId !== null ? (
        <View style={styles.pay}>
          <Text accessibilityRole="header" style={styles.payTitle}>
            Received payment
          </Text>
          <Text style={styles.sub}>{`Current dues: ${formatINR(serverDues, 2)}`}</Text>
          {Number(serverDues) > 0 ? (
            <>
              <TextField label="Amount received" value={amount} onChangeText={setAmount} error={payError} keyboardType="decimal-pad" placeholder="e.g. 500" />
              <Button title="Record payment" variant="secondary" busy={payBusy} onPress={receivePayment} />
            </>
          ) : null}
          {payNote ? <Text style={styles.ok}>{payNote}</Text> : null}
        </View>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  multiline: { minHeight: 80, paddingTop: spacing.md },
  err: { color: colors.danger, fontSize: font.sm, marginBottom: spacing.md },
  save: { marginTop: spacing.sm, marginBottom: spacing.xl },
  pay: { gap: spacing.sm, marginBottom: spacing.xl },
  payTitle: { fontSize: font.lg, fontWeight: "700", color: colors.green700 },
  sub: { fontSize: font.sm, color: colors.muted, marginBottom: spacing.sm },
  ok: { fontSize: font.sm, color: colors.green700 },
});
