import type { ColorValue } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ShopProfileProvider } from "../../src/shop/ShopProfileContext";
import { colors, font } from "../../src/theme";

type IconName = keyof typeof Ionicons.glyphMap;

const icon = (name: IconName, focused: IconName) =>
  function TabIcon({ color, size, focused: f }: { color: ColorValue; size: number; focused: boolean }) {
    return <Ionicons name={f ? focused : name} size={size} color={color as string} />;
  };

export default function PublicLayout() {
  const insets = useSafeAreaInsets();
  return (
    <ShopProfileProvider>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.green700,
          tabBarInactiveTintColor: colors.muted,
          tabBarLabelStyle: { fontSize: font.xs, fontWeight: "600" },
          tabBarStyle: { height: 56 + insets.bottom, paddingBottom: insets.bottom, paddingTop: 6 },
        }}
      >
        <Tabs.Screen name="index" options={{ title: "Home", tabBarIcon: icon("home-outline", "home") }} />
        <Tabs.Screen name="shop" options={{ title: "Shop", tabBarIcon: icon("bag-outline", "bag") }} />
        <Tabs.Screen name="about" options={{ title: "About", tabBarIcon: icon("information-circle-outline", "information-circle") }} />
        <Tabs.Screen name="contact" options={{ title: "Contact", tabBarIcon: icon("call-outline", "call") }} />
        <Tabs.Screen name="product/[slug]" options={{ href: null }} />
        <Tabs.Screen name="category/[slug]" options={{ href: null }} />
      </Tabs>
    </ShopProfileProvider>
  );
}
