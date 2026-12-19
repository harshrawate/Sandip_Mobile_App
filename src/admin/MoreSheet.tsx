import { usePathname, useRouter } from "expo-router";
import { Pressable, StyleSheet, Text } from "react-native";
import { useAuth } from "../auth/AuthContext";
import { BottomSheet } from "../components/BottomSheet";
import { markIntentionalLogout } from "./logoutIntent";
import { colors, font, radius, spacing } from "../theme";

interface Item {
  label: string;
  href: "/admin/products" | "/admin/offers" | "/admin/stock" | "/admin/employees" | "/admin/shop-profile";
  adminOnly?: boolean;
}

export const MORE_ITEMS: Item[] = [
  { label: "Products", href: "/admin/products" },
  { label: "Offers", href: "/admin/offers" },
  { label: "Stock", href: "/admin/stock" },
  { label: "Employees", href: "/admin/employees", adminOnly: true },
  { label: "Shop profile", href: "/admin/shop-profile", adminOnly: true },
];

export function isMorePath(pathname: string): boolean {
  return MORE_ITEMS.some((i) => pathname === i.href || pathname.startsWith(`${i.href}/`));
}

export function MoreSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const items = MORE_ITEMS.filter((i) => !i.adminOnly || user?.role === "admin");

  return (
    <BottomSheet visible={visible} onClose={onClose}>
      {items.map((i) => {
        const active = pathname === i.href || pathname.startsWith(`${i.href}/`);
        return (
          <Row
            key={i.href}
            label={i.label}
            active={active}
            onPress={() => {
              onClose();
              router.navigate(i.href);
            }}
          />
        );
      })}
      <Row
        label="Exit to shop view"
        onPress={() => {
          onClose();
          router.replace("/");
        }}
      />
      <Row
        label="Logout"
        danger
        onPress={() => {
          onClose();
          // The guard reads this flag and redirects to the public home even if the navigation below has not committed yet.
          markIntentionalLogout();
          router.replace("/");
          logout();
        }}
      />
    </BottomSheet>
  );
}

function Row({ label, onPress, active, danger }: { label: string; onPress: () => void; active?: boolean; danger?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!active }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, active && styles.active, pressed && styles.pressed]}
    >
      <Text style={[styles.text, active && styles.activeText, danger && styles.danger]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 48, justifyContent: "center", paddingHorizontal: spacing.md, borderRadius: radius.md },
  active: { backgroundColor: colors.green50 },
  pressed: { opacity: 0.8 },
  text: { fontSize: font.md, color: colors.ink, fontWeight: "600" },
  activeText: { color: colors.green700 },
  danger: { color: colors.danger },
});
