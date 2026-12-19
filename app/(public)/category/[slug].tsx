import { StyleSheet, Text, View } from "react-native";
import { colors, font, spacing } from "../../../src/theme";

export default function CategoryPage() {
  return (
    <View style={styles.c}>
      <Text style={styles.t}>Category</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  c: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.lg, backgroundColor: colors.bg },
  t: { fontSize: font.xl, fontWeight: "700", color: colors.green700 },
});
