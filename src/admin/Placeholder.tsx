import { StyleSheet, Text } from "react-native";
import { EmptyState } from "../components/EmptyState";
import { ScreenContainer } from "../components/ScreenContainer";
import { colors, font } from "../theme";

/** Stand-in body for admin screens that later tasks fill in. */
export function AdminPlaceholder({ title }: { title: string }) {
  return (
    <ScreenContainer>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <EmptyState title="Coming soon" />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: font.xl, fontWeight: "700", color: colors.green700 },
});
