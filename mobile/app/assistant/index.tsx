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

interface PendingAction {
  tool: "createGoal" | "addSteps" | "updateGoal" | "logCheckin";
  summary: string;
  details?: string[];
  args: Record<string, unknown>;
}

interface AssistantPayload {
  message?: string;
  audioBase64?: string;
  audioMimeType?: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  actions?: ActionItem[];
  pendingActions?: PendingAction[];
  pendingStatus?: "pending" | "confirmed" | "cancelled";
  failed?: boolean;
  errorText?: string;
  retryPayload?: AssistantPayload;
}

interface AssistantApiResponse {
  configured: boolean;
  reply: string;
  actions: ActionItem[];
  pendingActions?: PendingAction[];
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
    payload: AssistantPayload,
    retryMessageId?: string,
  ) => {
    const targetId = retryMessageId ?? `u-${Date.now()}`;
    const history = messages
      .filter((m) => m.id !== "welcome" && !m.failed && m.id !== targetId)
      .slice(-12)
      .map((m) => ({ role: m.role, text: m.text }));

    if (retryMessageId) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === retryMessageId ? { ...m, failed: false, errorText: undefined } : m,
        ),
      );
    } else {
      const userMsg: ChatMessage = {
        id: targetId,
        role: "user",
        text: displayText,
      };
      setMessages((prev) => [...prev, userMsg]);
    }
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
        pendingActions: res.data.pendingActions,
        pendingStatus:
          res.data.pendingActions && res.data.pendingActions.length > 0 ? "pending" : undefined,
      };
      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === targetId
            ? { ...m, failed: false, errorText: undefined, retryPayload: undefined }
            : m,
        ),
        botMsg,
      ]);

      if (res.data.actions?.some((a) => a.ok && a.tool !== "listGoals")) {
        await Promise.all([
          qc.invalidateQueries({ queryKey: ["goals"] }),
          qc.invalidateQueries({ queryKey: ["today-steps"] }),
          qc.invalidateQueries({ queryKey: ["domain-stats"] }),
        ]);
      }
    } catch (e) {
      const errorText = e instanceof Error ? e.message : "Failed to send message.";
      setMessages((prev) =>
        prev.map((m) =>
          m.id === targetId ? { ...m, failed: true, errorText, retryPayload: payload } : m,
        ),
      );
    } finally {
      setSending(false);
      scrollToBottom();
    }
  };

  const handleRetry = (msg: ChatMessage) => {
    if (sending || !msg.retryPayload) return;
    void sendPayload(msg.text, msg.retryPayload, msg.id);
  };

  const handleConfirmPending = async (msg: ChatMessage) => {
    if (sending || !msg.pendingActions || msg.pendingActions.length === 0) return;
    setSending(true);
    scrollToBottom();
    try {
      const res = await apiFetch<AssistantApiResponse>("/api/assistant", {
        method: "POST",
        body: JSON.stringify({
          confirmActions: msg.pendingActions.map((p) => ({ tool: p.tool, args: p.args })),
        }),
      });
      setMessages((prev) => [
        ...prev.map((m) => (m.id === msg.id ? { ...m, pendingStatus: "confirmed" as const } : m)),
        {
          id: `c-${Date.now()}`,
          role: "model",
          text: res.data.reply,
          actions: res.data.actions,
        },
      ]);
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
          text: e instanceof Error ? e.message : "Could not complete action. Please try again.",
        },
      ]);
    } finally {
      setSending(false);
      scrollToBottom();
    }
  };

  const handleCancelPending = (msg: ChatMessage) => {
    setMessages((prev) => [
      ...prev.map((m) => (m.id === msg.id ? { ...m, pendingStatus: "cancelled" as const } : m)),
      { id: `x-${Date.now()}`, role: "model", text: "Cancelled — nothing was changed." },
    ]);
    scrollToBottom();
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
                    borderColor: m.failed ? "#E57373" : isUser ? colors.primary : colors.border,
                    opacity: m.failed ? 0.85 : 1,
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

              {isUser && m.failed && (
                <View style={styles.errorRow}>
                  <Ionicons name="alert-circle" size={14} color="#E57373" />
                  <Text style={styles.errorRowText} numberOfLines={2}>
                    {m.errorText ?? "Failed to send."}
                  </Text>
                  <TouchableOpacity
                    style={[
                      styles.retryBtn,
                      { borderColor: "#E57373", opacity: sending ? 0.5 : 1 },
                    ]}
                    onPress={() => handleRetry(m)}
                    disabled={sending}
                  >
                    <Ionicons name="refresh" size={12} color="#E57373" />
                    <Text style={styles.retryBtnText}>Try again</Text>
                  </TouchableOpacity>
                </View>
              )}

              {m.pendingActions && m.pendingActions.length > 0 && (
                <View
                  style={[
                    styles.confirmCard,
                    { backgroundColor: colors.cardBackground, borderColor: colors.border },
                  ]}
                >
                  {m.pendingActions.map((p, i) => (
                    <View key={`${m.id}-p-${i}`} style={styles.confirmItem}>
                      <Text style={[styles.confirmSummary, { color: colors.textPrimary }]}>
                        {p.summary}
                      </Text>
                      {p.details && p.details.length > 0 && (
                        <View style={styles.confirmDetails}>
                          {p.details.map((d, j) => (
                            <Text
                              key={`${m.id}-p-${i}-d-${j}`}
                              style={[styles.confirmDetailText, { color: colors.textSecondary }]}
                            >
                              {d}
                            </Text>
                          ))}
                        </View>
                      )}
                    </View>
                  ))}

                  {m.pendingStatus === "pending" && (
                    <View style={styles.confirmBtns}>
                      <TouchableOpacity
                        style={[
                          styles.confirmBtn,
                          {
                            borderColor: colors.border,
                            backgroundColor: colors.cardBackgroundLight,
                          },
                        ]}
                        onPress={() => handleCancelPending(m)}
                        disabled={sending}
                      >
                        <Text style={[styles.confirmBtnText, { color: colors.textSecondary }]}>
                          Cancel
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[
                          styles.confirmBtn,
                          {
                            borderColor: colors.primary,
                            backgroundColor: colors.primary,
                            opacity: sending ? 0.6 : 1,
                          },
                        ]}
                        onPress={() => void handleConfirmPending(m)}
                        disabled={sending}
                      >
                        <Text style={[styles.confirmBtnText, { color: colors.background }]}>
                          Confirm
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {m.pendingStatus === "confirmed" && (
                    <Text style={[styles.confirmStatus, { color: "#7FBF7F" }]}>Confirmed</Text>
                  )}
                  {m.pendingStatus === "cancelled" && (
                    <Text style={[styles.confirmStatus, { color: colors.textTertiary }]}>
                      Cancelled
                    </Text>
                  )}
                </View>
              )}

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
  errorRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: 6,
  },
  errorRowText: {
    fontSize: 11,
    color: "#E57373",
    flexShrink: 1,
  },
  retryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  retryBtnText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#E57373",
  },
  confirmCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  confirmItem: { gap: 4 },
  confirmSummary: { fontSize: 13, fontWeight: "600" },
  confirmDetails: { paddingLeft: 8, gap: 2 },
  confirmDetailText: { fontSize: 12, lineHeight: 17 },
  confirmBtns: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 4,
  },
  confirmBtn: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  confirmBtnText: { fontSize: 12, fontWeight: "600" },
  confirmStatus: { fontSize: 11, fontWeight: "600" },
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
