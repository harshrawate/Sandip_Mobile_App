import { StyleSheet, Text, View } from "react-native";
import { BackHeader } from "../../../src/components/BackHeader";
import { colors, font, spacing } from "../../../src/theme";

export default function CategoryPlaceholder() {
  return (
    <View style={styles.c}>
      <BackHeader title="Category" />
      <View style={styles.body}>
        <Text style={styles.t}>Category</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  c: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.lg },
  t: { fontSize: font.xl, fontWeight: "700", color: colors.green700 },
});
