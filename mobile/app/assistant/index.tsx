import React, { useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import {
  useAudioRecorder,
  useAudioRecorderState,
  RecordingPresets,
  setAudioModeAsync,
  requestRecordingPermissionsAsync,
} from "expo-audio";
import { useTheme } from "@/src/contexts/ThemeContext";
import { Typography, Spacing, getCardStyle } from "@/constants/DesignTokens";
import { apiFetch } from "@/src/lib/apiClient";

interface ActionItem {
  tool: string;
  summary: string;
  ok: boolean;
}

interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  actions?: ActionItem[];
}

interface AssistantApiResponse {
  configured: boolean;
  reply: string;
  actions: ActionItem[];
}

async function uriToBase64(uri: string): Promise<string> {
  const res = await fetch(uri);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result === "string") {
        const commaIdx = result.indexOf(",");
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      } else {
        reject(new Error("Failed to read audio"));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read audio"));
    reader.readAsDataURL(blob);
  });
}

export default function AssistantScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(audioRecorder);
  const isRecording = recorderState.isRecording;

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "model",
      text: "Hi! Ask me to list your goals, create a new goal, update dates/status, or log a check-in — type or tap the mic.",
    },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [notConfigured, setNotConfigured] = useState(false);

  const scrollToBottom = () => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
  };

  const sendPayload = async (
    displayText: string,
    payload: { message?: string; audioBase64?: string; audioMimeType?: string },
  ) => {
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: displayText,
    };
    const history = messages
      .filter((m) => m.id !== "welcome")
      .slice(-12)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setSending(true);
    scrollToBottom();

    try {
      const res = await apiFetch<AssistantApiResponse>("/api/assistant", {
        method: "POST",
        body: JSON.stringify({ ...payload, history }),
      });

      if (!res.data.configured) {
        setNotConfigured(true);
      }

      const botMsg: ChatMessage = {
        id: `m-${Date.now()}`,
        role: "model",
        text: res.data.reply,
        actions: res.data.actions,
      };
      setMessages((prev) => [...prev, botMsg]);

      if (res.data.actions?.some((a) => a.ok && a.tool !== "listGoals")) {
        await Promise.all([
          qc.invalidateQueries({ queryKey: ["goals"] }),
          qc.invalidateQueries({ queryKey: ["today-steps"] }),
          qc.invalidateQueries({ queryKey: ["domain-stats"] }),
        ]);
      }
    } catch (e) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "model",
          text: e instanceof Error ? `Error: ${e.message}` : "Something went wrong.",
        },
      ]);
    } finally {
      setSending(false);
      scrollToBottom();
    }
  };

  const handleSendText = async () => {
    const trimmed = input.trim();
    if (!trimmed || sending) return;
    setInput("");
    await sendPayload(trimmed, { message: trimmed });
  };

  const toggleRecording = async () => {
    if (sending) return;

    if (isRecording) {
      try {
        await audioRecorder.stop();
        const uri = audioRecorder.uri;
        await setAudioModeAsync({ allowsRecording: false });
        if (!uri) return;
        const audioBase64 = await uriToBase64(uri);
        await sendPayload("🎤 Voice message", {
          audioBase64,
          audioMimeType: Platform.OS === "ios" ? "audio/m4a" : "audio/mp4",
        });
      } catch (e) {
        Alert.alert("Voice error", e instanceof Error ? e.message : "Could not process audio");
      }
      return;
    }

    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          "Microphone access needed",
          "Enable microphone permission to send voice notes.",
        );
        return;
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
    } catch (e) {
      Alert.alert("Mic unavailable", e instanceof Error ? e.message : "Could not start recording");
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Ionicons name="sparkles-outline" size={18} color={colors.primary} />
          <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Assistant</Text>
        </View>
        <View style={{ width: 24 }} />
      </View>

      {notConfigured && (
        <View style={[styles.notice, { backgroundColor: "#C8A96E20", borderColor: "#C8A96E" }]}>
          <Text style={[styles.noticeText, { color: "#C8A96E" }]}>
            GEMINI_API_KEY not set in backend/.env yet — replies are running in setup mode.
          </Text>
        </View>
      )}

      {/* Messages */}
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.messages}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {messages.map((m) => {
          const isUser = m.role === "user";
          return (
            <View
              key={m.id}
              style={[styles.bubbleWrap, isUser ? styles.bubbleWrapUser : styles.bubbleWrapBot]}
            >
              <View
                style={[
                  styles.bubble,
                  isUser ? null : getCardStyle("small"),
                  {
                    backgroundColor: isUser ? colors.primary : colors.cardBackground,
                    borderColor: isUser ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.bubbleText,
                    { color: isUser ? colors.background : colors.textPrimary },
                  ]}
                >
                  {m.text}
                </Text>
              </View>

              {m.actions && m.actions.length > 0 && (
                <View style={styles.actionsWrap}>
                  {m.actions.map((a, i) => (
                    <View
                      key={`${m.id}-a-${i}`}
                      style={[
                        styles.actionPill,
                        {
                          backgroundColor: a.ok ? "#7FBF7F20" : "#E5737320",
                          borderColor: a.ok ? "#7FBF7F" : "#E57373",
                        },
                      ]}
                    >
                      <Ionicons
                        name={a.ok ? "checkmark-circle" : "alert-circle"}
                        size={13}
                        color={a.ok ? "#7FBF7F" : "#E57373"}
                      />
                      <Text
                        style={[styles.actionPillText, { color: a.ok ? "#7FBF7F" : "#E57373" }]}
                      >
                        {a.summary}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          );
        })}

        {sending && (
          <View style={[styles.bubbleWrap, styles.bubbleWrapBot]}>
            <View
              style={[
                styles.bubble,
                { backgroundColor: colors.cardBackground, borderColor: colors.border },
              ]}
            >
              <ActivityIndicator size="small" color={colors.primary} />
            </View>
          </View>
        )}
      </ScrollView>

      {/* Composer */}
      <View
        style={[
          styles.composer,
          {
            borderTopColor: colors.border,
            backgroundColor: colors.background,
            paddingBottom: insets.bottom + Spacing.sm,
          },
        ]}
      >
        <TouchableOpacity
          style={[
            styles.iconBtn,
            {
              backgroundColor: isRecording ? "#E57373" : colors.cardBackgroundLight,
              borderColor: isRecording ? "#E57373" : colors.border,
            },
          ]}
          onPress={toggleRecording}
          disabled={sending}
        >
          <Ionicons
            name={isRecording ? "stop" : "mic-outline"}
            size={20}
            color={isRecording ? "#fff" : colors.textPrimary}
          />
        </TouchableOpacity>

        <TextInput
          style={[
            styles.input,
            {
              backgroundColor: colors.cardBackground,
              borderColor: colors.border,
              color: colors.textPrimary,
            },
          ]}
          placeholder={isRecording ? "Recording... tap stop to send" : "Message assistant..."}
          placeholderTextColor={colors.textTertiary}
          value={input}
          onChangeText={setInput}
          editable={!isRecording && !sending}
          onSubmitEditing={handleSendText}
          returnKeyType="send"
        />

        <TouchableOpacity
          style={[
            styles.iconBtn,
            {
              backgroundColor: input.trim() ? colors.primary : colors.cardBackgroundLight,
              borderColor: input.trim() ? colors.primary : colors.border,
            },
          ]}
          onPress={handleSendText}
          disabled={!input.trim() || sending || isRecording}
        >
          <Ionicons
            name="send"
            size={18}
            color={input.trim() ? colors.background : colors.textTertiary}
          />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.xxl,
    paddingVertical: Spacing.lg,
  },
  headerCenter: { flexDirection: "row", alignItems: "center", gap: 6 },
  headerTitle: { ...Typography.title3 },
  notice: {
    marginHorizontal: Spacing.xxl,
    marginBottom: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: 10,
    borderWidth: 1,
  },
  noticeText: { fontSize: 12, textAlign: "center" },
  messages: {
    paddingHorizontal: Spacing.xxl,
    paddingVertical: Spacing.sm,
    gap: Spacing.md,
  },
  bubbleWrap: { maxWidth: "86%", gap: 6 },
  bubbleWrapUser: { alignSelf: "flex-end", alignItems: "flex-end" },
  bubbleWrapBot: { alignSelf: "flex-start", alignItems: "flex-start" },
  bubble: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bubbleText: { ...Typography.body2, lineHeight: 20 },
  actionsWrap: { gap: 4 },
  actionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  actionPillText: { fontSize: 11, fontWeight: "600" },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
  },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
