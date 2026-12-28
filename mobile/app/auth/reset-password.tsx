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
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { useAuth } from "@/src/features/auth/useAuth";
import { useTheme } from "@/src/contexts/ThemeContext";
import { ColorScheme } from "@/constants/Colors";

export default function ResetPasswordScreen() {
  const { colors } = useTheme();
  const { resetPassword } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string; devToken?: string }>();

  const [token, setToken] = useState(params.devToken ?? "");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [succeeded, setSucceeded] = useState(false);

  const handleSubmit = async () => {
    setLocalError(null);
    if (!token.trim()) {
      setLocalError("Please enter your reset token.");
      return;
    }
    if (password.length < 8) {
      setLocalError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setLocalError("Passwords do not match.");
      return;
    }

    try {
      await resetPassword.mutateAsync({ token: token.trim(), password });
      setSucceeded(true);
    } catch {
      // error displayed via resetPassword.error
    }
  };

  const s = styles(colors);
  const errorMessage = localError ?? resetPassword.error?.message;

  if (succeeded) {
    return (
      <View style={s.container}>
        <View style={s.inner}>
          <Text style={s.title}>Password updated</Text>
          <Text style={s.subtitle}>
            Your password has been reset. You can now sign in with your new password.
          </Text>
          <TouchableOpacity style={s.button} onPress={() => router.replace("/auth/login")}>
            <Text style={s.buttonText}>Back to Sign In</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={s.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={s.inner}>
        <Text style={s.title}>Set new password</Text>
        <Text style={s.subtitle}>
          {params.email
            ? `If an account exists for ${params.email}, a reset token was generated. Enter it below along with your new password.`
            : "Enter the reset token and choose a new password."}
        </Text>

        {params.devToken ? (
          <Text style={s.devNotice}>
            Dev mode: reset token pre-filled from the backend response.
          </Text>
        ) : null}

        {errorMessage && <Text style={s.error}>{errorMessage}</Text>}

        <TextInput
          style={s.input}
          placeholder="Reset token"
          placeholderTextColor={colors.textTertiary}
          value={token}
          onChangeText={setToken}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <TextInput
          style={s.input}
          placeholder="New password (min 8 characters)"
          placeholderTextColor={colors.textTertiary}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
        />
        <TextInput
          style={s.input}
          placeholder="Confirm new password"
          placeholderTextColor={colors.textTertiary}
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          secureTextEntry
        />

        <TouchableOpacity
          style={[s.button, resetPassword.isPending && s.buttonDisabled]}
          onPress={handleSubmit}
          disabled={resetPassword.isPending}
        >
          {resetPassword.isPending ? (
            <ActivityIndicator color={colors.background} />
          ) : (
            <Text style={s.buttonText}>Reset Password</Text>
          )}
        </TouchableOpacity>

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
    devNotice: {
      fontSize: 12,
      color: colors.primary,
      marginBottom: 4,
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
