import { Ionicons } from "@expo/vector-icons";
import { Redirect, Tabs, usePathname, useRouter, useSegments } from "expo-router";
import { useEffect, useState, type ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View, type ColorValue } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { isIntentionalLogout, markIntentionalLogout } from "../../src/admin/logoutIntent";
import { isMorePath, MoreSheet } from "../../src/admin/MoreSheet";
import { useAuth } from "../../src/auth/AuthContext";
import { Button } from "../../src/components/Button";
import { ErrorRetry } from "../../src/components/ErrorRetry";
import { PageLoader } from "../../src/components/Loader";
import { colors, font, spacing } from "../../src/theme";

type IconName = keyof typeof Ionicons.glyphMap;
type ScreenProps = ComponentProps<typeof Tabs.Screen>;

const icon = (name: IconName, focused: IconName) =>
  function TabIcon({ color, size, focused: f }: { color: ColorValue; size: number; focused: boolean }) {
    return <Ionicons name={f ? focused : name} size={size} color={color as string} />;
  };

const HIDDEN: ScreenProps["options"] = { href: null };

export default function AdminLayout() {
  const { user, loading, restoreFailed, retryRestore, logout } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  // The login route is never guarded: it is where the guard sends people.
  const onLogin = (segments as string[])[1] === "login";

  // A signed-in session clears any leftover logout intent.
  useEffect(() => {
    if (user) markIntentionalLogout(false);
  }, [user]);

  // Consume the intent once the admin area is left, so a later anonymous visit to /admin goes to the login screen.
  useEffect(() => () => markIntentionalLogout(false), []);

  if (loading) return <PageLoader />;
  if (restoreFailed) return <ErrorRetry message="Could not reach the server to restore your session." onRetry={retryRestore} />;
  if (!onLogin) {
    if (!user) return <Redirect href={isIntentionalLogout() ? "/" : "/admin/login"} />;
    if (user.role !== "admin" && user.role !== "employee") {
      return (
        <SafeAreaView style={styles.notAllowed}>
          <Text accessibilityRole="header" style={styles.naTitle}>
            Not allowed
          </Text>
          <Text style={styles.naText}>Your account does not have access to the staff area.</Text>
          <Button title="Exit" onPress={() => router.replace("/")} />
          <Button
            title="Logout"
            variant="secondary"
            onPress={() => {
              markIntentionalLogout();
              router.replace("/");
              logout();
            }}
          />
        </SafeAreaView>
      );
    }
  }

  const moreActive = isMorePath(pathname);
  return (
    <>
      <Tabs
        backBehavior="history"
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.green700,
          tabBarInactiveTintColor: colors.muted,
          tabBarLabelStyle: { fontSize: font.xs, fontWeight: "600" },
          tabBarStyle: onLogin ? { display: "none" } : { height: 64 + insets.bottom, paddingBottom: insets.bottom, paddingTop: 6 },
        }}
      >
        <Tabs.Screen name="index" options={{ title: "Dashboard", tabBarIcon: icon("speedometer-outline", "speedometer") }} />
        <Tabs.Screen name="bookings" options={{ title: "Bookings", tabBarIcon: icon("calendar-outline", "calendar") }} />
        <Tabs.Screen name="customers/index" options={{ title: "Customers", tabBarIcon: icon("people-outline", "people") }} />
        <Tabs.Screen name="customers/[id]" options={HIDDEN} />
        <Tabs.Screen name="invoices/index" options={{ title: "Invoices", tabBarIcon: icon("receipt-outline", "receipt") }} />
        <Tabs.Screen name="invoices/new" options={HIDDEN} />
        <Tabs.Screen name="invoices/[id]" options={HIDDEN} />
        <Tabs.Screen
          name="more"
          options={{
            title: "More",
            tabBarButton: () => (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="More"
                accessibilityState={{ selected: moreActive }}
                onPress={() => setMoreOpen(true)}
                style={styles.moreBtn}
              >
                <Ionicons name="ellipsis-horizontal" size={24} color={moreActive ? colors.green700 : colors.muted} />
                <Text style={[styles.moreLabel, { color: moreActive ? colors.green700 : colors.muted }]}>More</Text>
              </Pressable>
            ),
          }}
        />
        <Tabs.Screen name="products/index" options={HIDDEN} />
        <Tabs.Screen name="products/[id]" options={HIDDEN} />
        <Tabs.Screen name="offers/index" options={HIDDEN} />
        <Tabs.Screen name="offers/[id]" options={HIDDEN} />
        <Tabs.Screen name="stock/index" options={HIDDEN} />
        <Tabs.Screen name="stock/[id]" options={HIDDEN} />
        <Tabs.Screen name="employees" options={HIDDEN} />
        <Tabs.Screen name="shop-profile" options={HIDDEN} />
        <Tabs.Screen name="login" options={HIDDEN} />
      </Tabs>
      {onLogin ? null : <MoreSheet visible={moreOpen} onClose={() => setMoreOpen(false)} />}
    </>
  );
}

const styles = StyleSheet.create({
  moreBtn: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 48 },
  moreLabel: { fontSize: font.xs, fontWeight: "600" },
  notAllowed: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl, gap: spacing.md, backgroundColor: colors.bg },
  naTitle: { fontSize: font.xl, fontWeight: "700", color: colors.danger },
  naText: { fontSize: font.md, color: colors.muted, textAlign: "center" },
});
