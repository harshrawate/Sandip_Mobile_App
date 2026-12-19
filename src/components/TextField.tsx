import { StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { colors, font, radius, spacing } from "../theme";

interface Props extends TextInputProps {
  label: string;
  error?: string | null;
}

export function TextField({ label, error, style, ...rest }: Props) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error ?? undefined}
        placeholderTextColor={colors.muted}
        {...rest}
        style={[styles.input, error ? styles.inputError : null, style]}
      />
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.lg },
  label: { fontSize: font.sm, fontWeight: "600", color: colors.ink, marginBottom: spacing.xs },
  input: {
    minHeight: 48,
    fontSize: font.md,
    color: colors.ink,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.bg,
  },
  inputError: { borderColor: colors.danger },
  error: { color: colors.danger, fontSize: font.sm, marginTop: spacing.xs },
});
