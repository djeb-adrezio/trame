import React, { forwardRef, useState, type ReactNode } from "react";
import { StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { colors, fonts } from "@/theme";
import { T } from "./Text";

export type InputProps = TextInputProps & { invalid?: boolean; height?: number; pill?: boolean };

/** Champ de saisie (input) : 48 px, bordure grise, noire au focus, rouge en erreur. */
export const Input = forwardRef<React.ComponentRef<typeof TextInput>, InputProps>(function Input({ invalid, height = 48, pill, style, multiline, onFocus, onBlur, ...rest }, ref) {
  const [focus, setFocus] = useState(false);
  return (
    <TextInput
      ref={ref}
      placeholderTextColor={colors.text4}
      selectionColor={colors.mauve}
      maxFontSizeMultiplier={1.5}
      multiline={multiline}
      onFocus={(e) => {
        setFocus(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocus(false);
        onBlur?.(e);
      }}
      {...rest}
      style={[
        styles.input,
        multiline ? { minHeight: 96, paddingTop: 12, textAlignVertical: "top" } : { height },
        pill && { borderRadius: height / 2, paddingHorizontal: 16 },
        { borderColor: invalid ? colors.rouge : focus ? colors.ink : colors.line },
        style,
      ]}
    />
  );
});

/** Champ avec libellé, aide et message d'erreur (field). */
export function Field({ label, hint, error, children, optional }: { label: string; hint?: string; error?: string | null; children: ReactNode; optional?: boolean }) {
  return (
    <View style={{ gap: 6 }}>
      <T v="label">
        {label}
        {optional ? <T v="xs" c="text4">{"  facultatif"}</T> : null}
      </T>
      {children}
      {error ? (
        <T v="xs" style={{ color: colors.rougeInk }} accessibilityLiveRegion="polite">
          {error}
        </T>
      ) : hint ? (
        <T v="xs" c="text4">
          {hint}
        </T>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontFamily: fonts.regular, fontSize: 15, color: colors.text, backgroundColor: colors.bg },
});
