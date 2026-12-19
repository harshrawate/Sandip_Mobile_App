import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Badge, useVisitKey } from "../../src/admin/catalogUi";
import { useApi } from "../../src/api/ApiProvider";
import type { User } from "../../src/api/types";
import { useAuth } from "../../src/auth/AuthContext";
import { RequireRole } from "../../src/auth/RequireRole";
import { Button } from "../../src/components/Button";
import { Card } from "../../src/components/Card";
import { EmptyState } from "../../src/components/EmptyState";
import { ErrorRetry } from "../../src/components/ErrorRetry";
import { PageLoader } from "../../src/components/Loader";
import { ScreenContainer } from "../../src/components/ScreenContainer";
import { TextField } from "../../src/components/TextField";
import { useFetch } from "../../src/hooks/useFetch";
import { errorMessage } from "../../src/lib/errors";
import { colors, font, spacing } from "../../src/theme";

export default function Employees() {
  return (
    <RequireRole role="admin">
      <EmployeesScreen />
    </RequireRole>
  );
}

type Panel = { kind: "create" } | { kind: "edit"; id: number } | { kind: "reset"; id: number } | { kind: "deactivate"; id: number } | null;

function EmployeesScreen() {
  const api = useApi();
  const visit = useVisitKey();
  const state = useFetch<User[]>(() => api.get<User[]>("/api/employees"), [api, visit]);

  return (
    <ScreenContainer>
      <Text accessibilityRole="header" style={styles.title}>
        Employees
      </Text>
      {state.error && state.data === null ? (
        <ErrorRetry message={errorMessage(state.error, "Could not load employees.")} onRetry={state.reload} />
      ) : state.data === null ? (
        <PageLoader />
      ) : (
        <EmployeeList key={visit} users={state.data} reload={state.reload} />
      )}
    </ScreenContainer>
  );
}

function EmployeeList({ users, reload }: { users: User[]; reload: () => void }) {
  const api = useApi();
  const { user: me } = useAuth();
  const [panel, setPanel] = useState<Panel>(null);
  const [notice, setNotice] = useState("");
  // Changes with every opened panel so a panel never keeps text typed into an earlier one.
  const [opened, setOpened] = useState(0);

  const open = (p: Panel) => {
    setNotice("");
    setOpened((n) => n + 1);
    setPanel(p);
  };
  const done = (message: string) => {
    setPanel(null);
    setNotice(message);
    reload();
  };

  async function setActive(u: User, active: boolean) {
    await api.patch<User>(`/api/employees/${u.id}`, { is_active: active });
    done(active ? `${u.name} is active again.` : `${u.name} was deactivated and signed out.`);
  }

  return (
    <View>
      {panel?.kind === "create" ? null : <Button title="Add employee" onPress={() => open({ kind: "create" })} />}
      {panel?.kind === "create" ? <CreateForm key={opened} onCancel={() => setPanel(null)} onDone={done} /> : null}
      {notice ? (
        <Text accessibilityRole="alert" style={styles.notice}>
          {notice}
        </Text>
      ) : null}
      {users.length === 0 ? <EmptyState title="No employees yet" /> : null}
      <View style={styles.list}>
        {users.map((u) => {
          const mine = panel && panel.kind !== "create" && panel.id === u.id ? panel : null;
          return (
            <Card key={u.id} style={styles.card}>
              <Text style={styles.name}>{u.name}</Text>
              <Text style={styles.sub}>{u.email}</Text>
              <View style={styles.badges}>
                <Badge label={u.role === "admin" ? "Admin" : "Employee"} />
                <Badge label={u.is_active ? "Active" : "Inactive"} tone={u.is_active ? "green" : "red"} />
                {me?.id === u.id ? <Badge label="You" /> : null}
              </View>
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Button title="Edit" variant="secondary" compact height={44} accessibilityLabel={`Edit ${u.name}`} onPress={() => open({ kind: "edit", id: u.id })} />
                </View>
                <View style={styles.flex}>
                  <Button title="Reset password" variant="secondary" compact height={44} numberOfLines={1} accessibilityLabel={`Reset password for ${u.name}`} onPress={() => open({ kind: "reset", id: u.id })} />
                </View>
              </View>
              {u.is_active ? (
                <Button title="Deactivate" variant="danger" compact height={44} accessibilityLabel={`Deactivate ${u.name}`} onPress={() => open({ kind: "deactivate", id: u.id })} />
              ) : (
                <ActivateButton name={u.name} onActivate={() => setActive(u, true)} />
              )}
              {mine?.kind === "edit" ? <EditForm key={opened} user={u} onCancel={() => setPanel(null)} onDone={done} /> : null}
              {mine?.kind === "reset" ? <ResetForm key={opened} user={u} onCancel={() => setPanel(null)} onDone={done} /> : null}
              {mine?.kind === "deactivate" ? <ConfirmDeactivate key={opened} user={u} onCancel={() => setPanel(null)} onConfirm={() => setActive(u, false)} /> : null}
            </Card>
          );
        })}
      </View>
    </View>
  );
}

function ActivateButton({ name, onActivate }: { name: string; onActivate: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <View style={styles.gap}>
      <Button
        title="Activate"
        compact
        height={44}
        busy={busy}
        accessibilityLabel={`Activate ${name}`}
        onPress={async () => {
          setBusy(true);
          setErr("");
          try {
            await onActivate();
          } catch (e) {
            setErr(errorMessage(e, "Could not activate. Check your connection and try again."));
            setBusy(false);
          }
        }}
      />
      {err ? <Text accessibilityRole="alert" style={styles.err}>{err}</Text> : null}
    </View>
  );
}

function ConfirmDeactivate({ user, onCancel, onConfirm }: { user: User; onCancel: () => void; onConfirm: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function go() {
    setBusy(true);
    setErr("");
    try {
      await onConfirm();
    } catch (e) {
      setErr(errorMessage(e, "Could not deactivate. Check your connection and try again."));
      setBusy(false);
    }
  }
  return (
    <View style={styles.panel}>
      <Text style={styles.confirmText}>{`Deactivate ${user.name}? They are signed out and cannot log in until you activate them again.`}</Text>
      <View style={styles.row}>
        <View style={styles.flex}>
          <Button title="Cancel" variant="secondary" compact height={44} disabled={busy} onPress={onCancel} />
        </View>
        <View style={styles.flex}>
          <Button title="Yes, deactivate" variant="danger" compact height={44} busy={busy} onPress={go} />
        </View>
      </View>
      {err ? <Text accessibilityRole="alert" style={styles.err}>{err}</Text> : null}
    </View>
  );
}

function PasswordField({ label, value, onChange, error }: { label: string; value: string; onChange: (v: string) => void; error?: string }) {
  const [show, setShow] = useState(false);
  return (
    <View>
      <TextField label={label} value={value} onChangeText={onChange} error={error} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false} maxLength={128} />
      <Pressable accessibilityRole="button" accessibilityLabel={show ? `Hide ${label}` : `Show ${label}`} onPress={() => setShow((s) => !s)} style={styles.show}>
        <Text style={styles.showText}>{show ? "Hide password" : "Show password"}</Text>
      </Pressable>
    </View>
  );
}

function FormButtons({ busy, label, onCancel, onSave }: { busy: boolean; label: string; onCancel: () => void; onSave: () => void }) {
  return (
    <View style={styles.row}>
      <View style={styles.flex}>
        <Button title="Cancel" variant="secondary" compact height={44} disabled={busy} onPress={onCancel} />
      </View>
      <View style={styles.flex}>
        <Button title={label} compact height={44} busy={busy} onPress={onSave} />
      </View>
    </View>
  );
}

function validName(name: string): string | undefined {
  if (!name.trim()) return "Enter the name.";
  if (name.length > 120) return "Name can be at most 120 characters.";
}
function validEmail(email: string): string | undefined {
  const e = email.trim();
  if (e.length < 3) return "Enter the email address.";
  if (e.length > 255) return "Email can be at most 255 characters.";
  if (!/^\S+@\S+\.\S+$/.test(e)) return "Enter a valid email address.";
}
function validPassword(pw: string): string | undefined {
  if (pw.length < 8) return "Password must be at least 8 characters.";
  if (pw.length > 128) return "Password can be at most 128 characters.";
}

type Done = (message: string) => void;

function CreateForm({ onCancel, onDone }: { onCancel: () => void; onDone: Done }) {
  const api = useApi();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    if (busy) return;
    const e = { name: validName(name), email: validEmail(email), password: validPassword(password) };
    setErrors(e);
    setMessage("");
    if (e.name || e.email || e.password) return;
    setBusy(true);
    try {
      const u = await api.post<User>("/api/employees", { name: name.trim(), email: email.trim(), password });
      onDone(`${u.name} was added.`);
    } catch (err) {
      setMessage(errorMessage(err, "Could not save. Check your connection and try again."));
      setBusy(false);
    }
  }

  return (
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.panelTitle}>
        Add employee
      </Text>
      <TextField label="Name" value={name} onChangeText={setName} error={errors.name} maxLength={120} />
      <TextField label="Email" value={email} onChangeText={setEmail} error={errors.email} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={255} />
      <PasswordField label="Password" value={password} onChange={setPassword} error={errors.password} />
      {message ? <Text accessibilityRole="alert" style={styles.err}>{message}</Text> : null}
      <FormButtons busy={busy} label="Save employee" onCancel={onCancel} onSave={save} />
    </View>
  );
}

function EditForm({ user, onCancel, onDone }: { user: User; onCancel: () => void; onDone: Done }) {
  const api = useApi();
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    if (busy) return;
    const e = { name: validName(name), email: validEmail(email) };
    setErrors(e);
    setMessage("");
    if (e.name || e.email) return;
    setBusy(true);
    try {
      const body: Record<string, string> = {};
      if (name.trim() !== user.name) body.name = name.trim();
      if (email.trim().toLowerCase() !== user.email) body.email = email.trim();
      if (Object.keys(body).length) await api.patch<User>(`/api/employees/${user.id}`, body);
      onDone(`${name.trim()} was updated.`);
    } catch (err) {
      setMessage(errorMessage(err, "Could not save. Check your connection and try again."));
      setBusy(false);
    }
  }

  return (
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.panelTitle}>
        {`Edit ${user.name}`}
      </Text>
      <TextField label="Name" value={name} onChangeText={setName} error={errors.name} maxLength={120} />
      <TextField label="Email" value={email} onChangeText={setEmail} error={errors.email} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={255} />
      {message ? <Text accessibilityRole="alert" style={styles.err}>{message}</Text> : null}
      <FormButtons busy={busy} label="Save changes" onCancel={onCancel} onSave={save} />
    </View>
  );
}

function ResetForm({ user, onCancel, onDone }: { user: User; onCancel: () => void; onDone: Done }) {
  const api = useApi();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    if (busy) return;
    const e = validPassword(password);
    setError(e);
    setMessage("");
    if (e) return;
    setBusy(true);
    try {
      await api.post<User>(`/api/employees/${user.id}/reset-password`, { password });
      onDone(`Password for ${user.name} was reset. They are signed out everywhere.`);
    } catch (err) {
      setMessage(errorMessage(err, "Could not reset. Check your connection and try again."));
      setBusy(false);
    }
  }

  return (
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.panelTitle}>
        {`Reset password for ${user.name}`}
      </Text>
      <PasswordField label="New password" value={password} onChange={setPassword} error={error} />
      {message ? <Text accessibilityRole="alert" style={styles.err}>{message}</Text> : null}
      <FormButtons busy={busy} label="Save new password" onCancel={onCancel} onSave={save} />
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: font.xl, fontWeight: "700", color: colors.green700, marginBottom: spacing.md },
  notice: { fontSize: font.sm, color: colors.green700, marginTop: spacing.md },
  list: { gap: spacing.md, marginTop: spacing.lg },
  card: { gap: spacing.md },
  name: { fontSize: font.md, fontWeight: "600", color: colors.ink },
  sub: { fontSize: font.sm, color: colors.muted },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  row: { flexDirection: "row", gap: spacing.sm },
  flex: { flex: 1 },
  gap: { gap: spacing.sm },
  panel: { gap: spacing.sm, marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border },
  panelTitle: { fontSize: font.md, fontWeight: "700", color: colors.ink, marginBottom: spacing.sm },
  confirmText: { fontSize: font.sm, color: colors.ink },
  err: { fontSize: font.sm, color: colors.danger },
  show: { minHeight: 44, justifyContent: "center", marginTop: -spacing.md, marginBottom: spacing.sm },
  showText: { fontSize: font.sm, fontWeight: "600", color: colors.green700 },
});
