import { StyleSheet, Text, View } from "react-native";
import { colors, font, spacing } from "../theme";
import { Button } from "./Button";

export function ErrorRetry({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.wrap}>
      <Text accessibilityRole="alert" style={styles.msg}>
        {message}
      </Text>
      <Button title="Try again" variant="secondary" onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", padding: spacing.xl, gap: spacing.md },
  msg: { color: colors.danger, fontSize: font.md, textAlign: "center" },
});
