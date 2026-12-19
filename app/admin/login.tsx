import { Link, Redirect } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { useAuth } from "../../src/auth/AuthContext";
import { Button } from "../../src/components/Button";
import { TextField } from "../../src/components/TextField";
import { ApiError } from "../../src/lib/errors";
import { colors, font, spacing } from "../../src/theme";

export function loginErrorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 401) return "Invalid email or password";
    if (e.status === 429) return "Too many attempts. Please wait a minute and try again.";
    if (e.status === 0) return "Cannot reach the server. Check your connection and try again.";
    return e.message;
  }
  return "Something went wrong. Please try again.";
}

export default function AdminLogin() {
  const { user, login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Signed in (also right after a successful login): go to the dashboard; the admin guard handles role checks.
  if (user) return <Redirect href="/admin" />;

  async function submit() {
    if (busy) return;
    if (!email.trim() || !password) {
      setError("Enter your email and password");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await login(email.trim(), password);
    } catch (e) {
      setError(loginErrorMessage(e));
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right", "bottom"]}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={styles.title}>
            Staff login
          </Text>
          <TextField
            label="Email"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            textContentType="username"
            returnKeyType="next"
          />
          <TextField
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!show}
            autoCapitalize="none"
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={() => void submit()}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={show ? "Hide password" : "Show password"}
            onPress={() => setShow((s) => !s)}
            style={styles.toggle}
          >
            <Text style={styles.toggleText}>{show ? "Hide password" : "Show password"}</Text>
          </Pressable>
          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          ) : null}
          <Button title="Sign in" busy={busy} onPress={() => void submit()} />
          <Link href="/" replace asChild>
            <Pressable accessibilityRole="link" accessibilityLabel="Back to shop" style={styles.back}>
              <Text style={styles.toggleText}>Back to shop</Text>
            </Pressable>
          </Link>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  fill: { flex: 1 },
  content: { flexGrow: 1, justifyContent: "center", padding: spacing.xl, width: "100%", maxWidth: 420, alignSelf: "center" },
  title: { fontSize: font.xl, fontWeight: "700", color: colors.green700, marginBottom: spacing.xl },
  toggle: { minHeight: 48, justifyContent: "center", marginTop: -spacing.md },
  toggleText: { fontSize: font.sm, fontWeight: "600", color: colors.green700 },
  error: { color: colors.danger, fontSize: font.sm, marginBottom: spacing.md },
  back: { minHeight: 48, alignItems: "center", justifyContent: "center", marginTop: spacing.md },
});
