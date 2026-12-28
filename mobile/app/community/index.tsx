import React, { useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/src/contexts/ThemeContext";
import { Typography, Spacing, getCardStyle } from "@/constants/DesignTokens";
import {
  useCommunityPosts,
  useActivitySignals,
  useCreatePost,
  useCreateReply,
} from "@/src/features/community/useCommunity";
import type { LifeDomain } from "@better-you/shared";

const DOMAINS: LifeDomain[] = [
  "BODY",
  "MIND",
  "SOCIAL",
  "WORK",
  "MONEY",
  "SERVICE",
  "SPIRITUALITY",
];

function timeAgo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function CommunityScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [filterType, setFilterType] = useState<"BOOST_REQUEST" | "PROGRESS_SHARE" | undefined>(
    undefined,
  );
  const [composerOpen, setComposerOpen] = useState(false);
  const [postType, setPostType] = useState<"BOOST_REQUEST" | "PROGRESS_SHARE">("BOOST_REQUEST");
  const [postDomain, setPostDomain] = useState<LifeDomain>("BODY");
  const [postBody, setPostBody] = useState("");
  const [anonymous, setAnonymous] = useState(false);

  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");

  const { data: posts = [], isLoading: postsLoading, refetch } = useCommunityPosts(filterType);
  const { data: signals = [] } = useActivitySignals(10);
  const createPost = useCreatePost();
  const createReply = useCreateReply();

  const handleSubmitPost = async () => {
    const trimmed = postBody.trim();
    if (!trimmed) return;
    try {
      await createPost.mutateAsync({
        type: postType,
        domain: postDomain,
        body: trimmed,
        anonymous,
      });
      setPostBody("");
      setComposerOpen(false);
    } catch (e) {
      Alert.alert("Could not post", e instanceof Error ? e.message : "Request failed");
    }
  };

  const handleSubmitReply = async (postId: string) => {
    const trimmed = replyText.trim();
    if (!trimmed) return;
    try {
      await createReply.mutateAsync({ postId, body: trimmed });
      setReplyText("");
      setReplyingToId(null);
    } catch (e) {
      Alert.alert("Could not reply", e instanceof Error ? e.message : "Request failed");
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
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Community</Text>
        <TouchableOpacity
          onPress={() => setComposerOpen((o) => !o)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons
            name={composerOpen ? "close" : "add-circle-outline"}
            size={24}
            color={colors.primary}
          />
        </TouchableOpacity>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 36 }]}
        keyboardShouldPersistTaps="handled"
      >
        {/* Ambient signals */}
        {signals.length > 0 && (
          <View style={styles.signalsSection}>
            <Text style={[styles.sectionLabel, { color: colors.textTertiary }]}>LIVE PRESENCE</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.signalsRow}
            >
              {signals.map((sig) => (
                <View
                  key={sig.id}
                  style={[
                    styles.signalChip,
                    { backgroundColor: colors.cardBackground, borderColor: colors.border },
                  ]}
                >
                  <View style={[styles.signalDot, { backgroundColor: colors.primary }]} />
                  <Text style={[styles.signalText, { color: colors.textSecondary }]}>
                    {sig.summary}
                  </Text>
                  <Text style={[styles.signalTime, { color: colors.textTertiary }]}>
                    {timeAgo(sig.createdAt)}
                  </Text>
                </View>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Composer */}
        {composerOpen && (
          <View
            style={[
              styles.composerCard,
              getCardStyle("medium"),
              { backgroundColor: colors.cardBackground, borderColor: colors.primary },
            ]}
          >
            <View style={styles.chipRow}>
              {(
                [
                  { id: "BOOST_REQUEST", label: "Boost Request" },
                  { id: "PROGRESS_SHARE", label: "Progress Share" },
                ] as const
              ).map((opt) => {
                const active = postType === opt.id;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active
                          ? `${colors.primary}22`
                          : colors.cardBackgroundLight,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => setPostType(opt.id)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? colors.primary : colors.textSecondary },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.chipRow}>
                {DOMAINS.map((d) => {
                  const active = postDomain === d;
                  return (
                    <TouchableOpacity
                      key={d}
                      style={[
                        styles.domainChip,
                        {
                          backgroundColor: active
                            ? `${colors.primary}22`
                            : colors.cardBackgroundLight,
                          borderColor: active ? colors.primary : colors.border,
                        },
                      ]}
                      onPress={() => setPostDomain(d)}
                    >
                      <Text
                        style={[
                          styles.domainChipText,
                          { color: active ? colors.primary : colors.textTertiary },
                        ]}
                      >
                        {d}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>

            <TextInput
              style={[
                styles.textarea,
                {
                  backgroundColor: colors.cardBackgroundLight,
                  borderColor: colors.border,
                  color: colors.textPrimary,
                },
              ]}
              placeholder={
                postType === "BOOST_REQUEST"
                  ? "Ask for encouragement or a nudge..."
                  : "Share a small win or update..."
              }
              placeholderTextColor={colors.textTertiary}
              value={postBody}
              onChangeText={setPostBody}
              multiline
              textAlignVertical="top"
            />

            <View style={styles.composerFooter}>
              <TouchableOpacity style={styles.anonToggle} onPress={() => setAnonymous((a) => !a)}>
                <Ionicons
                  name={anonymous ? "checkbox" : "square-outline"}
                  size={18}
                  color={anonymous ? colors.primary : colors.textTertiary}
                />
                <Text style={[styles.anonText, { color: colors.textSecondary }]}>Anonymous</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.postBtn,
                  {
                    backgroundColor: postBody.trim() ? colors.primary : colors.cardBackgroundLight,
                    opacity: createPost.isPending ? 0.6 : 1,
                  },
                ]}
                onPress={handleSubmitPost}
                disabled={!postBody.trim() || createPost.isPending}
              >
                <Text
                  style={[
                    styles.postBtnText,
                    { color: postBody.trim() ? colors.background : colors.textTertiary },
                  ]}
                >
                  Post
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Filter pills */}
        <View style={styles.filterRow}>
          {[
            { id: undefined, label: "All" },
            { id: "BOOST_REQUEST" as const, label: "Boosts" },
            { id: "PROGRESS_SHARE" as const, label: "Wins" },
          ].map((f) => {
            const active = filterType === f.id;
            return (
              <TouchableOpacity
                key={f.label}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? `${colors.primary}22` : colors.cardBackground,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
                onPress={() => setFilterType(f.id)}
              >
                <Text
                  style={[
                    styles.filterText,
                    { color: active ? colors.primary : colors.textSecondary },
                  ]}
                >
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Posts list */}
        {postsLoading ? (
          <ActivityIndicator style={styles.loader} color={colors.primary} />
        ) : posts.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: colors.cardBackground, borderColor: colors.border },
            ]}
          >
            <Ionicons name="people-outline" size={28} color={colors.textTertiary} />
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              No posts yet. Tap + to request a boost or share a win.
            </Text>
            <TouchableOpacity onPress={() => refetch()}>
              <Text style={[styles.retryText, { color: colors.primary }]}>Refresh</Text>
            </TouchableOpacity>
          </View>
        ) : (
          posts.map((post) => (
            <View
              key={post.id}
              style={[
                styles.postCard,
                getCardStyle("medium"),
                { backgroundColor: colors.cardBackground, borderColor: colors.cardBorderHighlight },
              ]}
            >
              <View style={styles.postHeader}>
                <View style={styles.postMeta}>
                  <Text style={[styles.author, { color: colors.textPrimary }]}>
                    {post.authorName}
                  </Text>
                  <Text style={[styles.time, { color: colors.textTertiary }]}>
                    {timeAgo(post.createdAt)}
                  </Text>
                </View>
                <View
                  style={[
                    styles.typeBadge,
                    {
                      backgroundColor:
                        post.type === "BOOST_REQUEST" ? "#C8A96E22" : `${colors.primary}22`,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.typeBadgeText,
                      {
                        color: post.type === "BOOST_REQUEST" ? "#C8A96E" : colors.primary,
                      },
                    ]}
                  >
                    {post.type === "BOOST_REQUEST" ? "BOOST" : "WIN"}
                  </Text>
                </View>
              </View>

              <Text style={[styles.postBody, { color: colors.textPrimary }]}>{post.body}</Text>

              {post.domain && (
                <Text style={[styles.postDomain, { color: colors.textTertiary }]}>
                  {post.domain}
                </Text>
              )}

              {post.replies.length > 0 && (
                <View style={[styles.repliesWrap, { borderTopColor: colors.border }]}>
                  {post.replies.map((r) => (
                    <View key={r.id} style={styles.replyItem}>
                      <Text style={[styles.replyAuthor, { color: colors.textSecondary }]}>
                        {r.authorName} · {timeAgo(r.createdAt)}
                      </Text>
                      <Text style={[styles.replyBody, { color: colors.textPrimary }]}>
                        {r.body}
                      </Text>
                    </View>
                  ))}
                </View>
              )}

              {replyingToId === post.id ? (
                <View style={styles.replyBox}>
                  <TextInput
                    style={[
                      styles.replyInput,
                      {
                        backgroundColor: colors.cardBackgroundLight,
                        borderColor: colors.border,
                        color: colors.textPrimary,
                      },
                    ]}
                    placeholder="Write an encouraging reply..."
                    placeholderTextColor={colors.textTertiary}
                    value={replyText}
                    onChangeText={setReplyText}
                  />
                  <TouchableOpacity
                    style={[styles.replySendBtn, { backgroundColor: colors.primary }]}
                    onPress={() => handleSubmitReply(post.id)}
                    disabled={createReply.isPending}
                  >
                    <Ionicons name="send" size={16} color={colors.background} />
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.replyTrigger}
                  onPress={() => setReplyingToId(post.id)}
                >
                  <Ionicons name="chatbubble-outline" size={14} color={colors.textTertiary} />
                  <Text style={[styles.replyTriggerText, { color: colors.textTertiary }]}>
                    Reply
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          ))
        )}
      </ScrollView>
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
  headerTitle: { ...Typography.title3 },
  scroll: { paddingHorizontal: Spacing.xxl, gap: Spacing.md },
  sectionLabel: { ...Typography.body3, letterSpacing: 0.8, marginBottom: Spacing.xs },
  signalsSection: { marginBottom: Spacing.xs },
  signalsRow: { gap: Spacing.sm },
  signalChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  signalDot: { width: 6, height: 6, borderRadius: 3 },
  signalText: { fontSize: 12 },
  signalTime: { fontSize: 11 },
  composerCard: { padding: Spacing.md, gap: Spacing.sm, borderWidth: 1 },
  chipRow: { flexDirection: "row", gap: Spacing.xs },
  chip: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: "center",
  },
  chipText: { fontSize: 13, fontWeight: "600" },
  domainChip: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  domainChipText: { fontSize: 11, fontWeight: "600" },
  textarea: {
    borderWidth: 1,
    borderRadius: 10,
    padding: Spacing.md,
    minHeight: 84,
    fontSize: 14,
  },
  composerFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  anonToggle: { flexDirection: "row", alignItems: "center", gap: 6 },
  anonText: { fontSize: 13 },
  postBtn: { borderRadius: 8, paddingHorizontal: 18, paddingVertical: 8 },
  postBtnText: { fontSize: 13, fontWeight: "600" },
  filterRow: { flexDirection: "row", gap: Spacing.xs },
  filterChip: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  filterText: { fontSize: 13, fontWeight: "500" },
  loader: { marginTop: 32 },
  emptyCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: Spacing.xxl,
    alignItems: "center",
    gap: Spacing.sm,
  },
  emptyText: { ...Typography.body2, textAlign: "center" },
  retryText: { fontSize: 13, fontWeight: "600" },
  postCard: { padding: Spacing.lg, gap: Spacing.xs },
  postHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  postMeta: { flexDirection: "row", alignItems: "center", gap: 8 },
  author: { fontSize: 14, fontWeight: "600" },
  time: { fontSize: 12 },
  typeBadge: { borderRadius: 5, paddingHorizontal: 7, paddingVertical: 2 },
  typeBadgeText: { fontSize: 10, fontWeight: "700", letterSpacing: 0.5 },
  postBody: { ...Typography.body2, lineHeight: 20, marginTop: 4 },
  postDomain: { fontSize: 11, fontWeight: "600", marginTop: 2 },
  repliesWrap: { borderTopWidth: 1, marginTop: Spacing.sm, paddingTop: Spacing.sm, gap: 8 },
  replyItem: { gap: 2 },
  replyAuthor: { fontSize: 11, fontWeight: "600" },
  replyBody: { fontSize: 13 },
  replyBox: { flexDirection: "row", gap: 8, marginTop: Spacing.sm },
  replyInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
  },
  replySendBtn: {
    borderRadius: 8,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  replyTrigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: Spacing.xs,
    alignSelf: "flex-start",
  },
  replyTriggerText: { fontSize: 12, fontWeight: "500" },
});
