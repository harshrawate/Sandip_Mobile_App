import { StyleSheet, Text, View } from 'react-native';
import { colors, font, spacing } from '../src/theme';

export default function Index() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Sandip Mobile</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, padding: spacing.lg },
  title: { fontSize: font.xxl, fontWeight: '700', color: colors.green700 },
});
