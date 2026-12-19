import { StyleSheet, Text, View } from "react-native";
import { colors, font, spacing } from "../../../src/theme";

export default function ProductDetail() {
  return (
    <View style={styles.c}>
      <Text style={styles.t}>Product</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  c: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.lg, backgroundColor: colors.bg },
  t: { fontSize: font.xl, fontWeight: "700", color: colors.green700 },
});
