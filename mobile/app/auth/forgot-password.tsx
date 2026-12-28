import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from "react-native";
import { Link, useRouter } from "expo-router";
import { useAuth } from "@/src/features/auth/useAuth";
import { useTheme } from "@/src/contexts/ThemeContext";
import { ColorScheme } from "@/constants/Colors";

export default function ForgotPasswordScreen() {
  const { colors } = useTheme();
  const { forgotPassword } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = async () => {
    setLocalError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setLocalError("Please enter your email address.");
      return;
    }

    try {
      const res = await forgotPassword.mutateAsync({ email: trimmedEmail });
      router.push({
        pathname: "/auth/reset-password",
        params: {
          email: trimmedEmail,
          ...(res.data.devToken ? { devToken: res.data.devToken } : {}),
        },
      });
    } catch {
      // error displayed via forgotPassword.error
    }
  };

  const s = styles(colors);
  const errorMessage = localError ?? forgotPassword.error?.message;

  return (
    <KeyboardAvoidingView
      style={s.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={s.inner}>
        <Text style={s.title}>Reset password</Text>
        <Text style={s.subtitle}>
          Enter your email and we&apos;ll generate a reset token to set a new password.
        </Text>

        {errorMessage && <Text style={s.error}>{errorMessage}</Text>}

        <TextInput
          style={s.input}
          placeholder="Email"
          placeholderTextColor={colors.textTertiary}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          autoCorrect={false}
        />

        <TouchableOpacity
          style={[s.button, forgotPassword.isPending && s.buttonDisabled]}
          onPress={handleSubmit}
          disabled={forgotPassword.isPending}
        >
          {forgotPassword.isPending ? (
            <ActivityIndicator color={colors.background} />
          ) : (
            <Text style={s.buttonText}>Send Reset Token</Text>
          )}
        </TouchableOpacity>

        <Link href="/auth/reset-password" style={s.link}>
          Already have a token? <Text style={{ color: colors.primary }}>Enter it</Text>
        </Link>

        <Link href="/auth/login" style={s.link}>
          Back to <Text style={{ color: colors.primary }}>Sign In</Text>
        </Link>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = (colors: ColorScheme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    inner: {
      flex: 1,
      justifyContent: "center",
      paddingHorizontal: 28,
      gap: 12,
    },
    title: {
      fontSize: 28,
      fontWeight: "700",
      color: colors.textPrimary,
      marginBottom: 4,
    },
    subtitle: {
      fontSize: 15,
      color: colors.textSecondary,
      marginBottom: 12,
    },
    error: {
      fontSize: 13,
      color: "#E57373",
    },
    input: {
      backgroundColor: colors.cardBackground,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 16,
      paddingVertical: 14,
      fontSize: 15,
      color: colors.textPrimary,
    },
    button: {
      backgroundColor: colors.primary,
      borderRadius: 12,
      paddingVertical: 16,
      alignItems: "center",
      marginTop: 4,
    },
    buttonDisabled: {
      opacity: 0.6,
    },
    buttonText: {
      color: colors.background,
      fontSize: 15,
      fontWeight: "600",
    },
    link: {
      textAlign: "center",
      color: colors.textSecondary,
      fontSize: 14,
      marginTop: 8,
    },
  });
