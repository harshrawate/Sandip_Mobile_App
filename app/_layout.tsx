import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ApiProvider } from "../src/api/ApiProvider";
import { AuthProvider } from "../src/auth/AuthContext";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ApiProvider>
        <AuthProvider>
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerShown: false }} />
        </AuthProvider>
      </ApiProvider>
    </SafeAreaProvider>
  );
}
