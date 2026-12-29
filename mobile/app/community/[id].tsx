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
  RefreshControl,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/src/contexts/ThemeContext";
import { Typography, Spacing, getCardStyle } from "@/constants/DesignTokens";
import { usePostDetail, useCreateReply } from "@/src/features/community/useCommunity";
import { ReactionBar } from "@/components/community/ReactionBar";

function timeAgo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function PostDetailScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [replyText, setReplyText] = useState("");
  const detailQuery = usePostDetail(id ?? "");
  const createReply = useCreateReply();

  const firstPage = detailQuery.data?.pages[0];
  const post = firstPage?.post;
  const totalReplies = firstPage?.totalReplies ?? 0;
  const replies = detailQuery.data?.pages.flatMap((p) => p.replies) ?? [];

  const handleSendReply = async () => {
    const trimmed = replyText.trim();
    if (!trimmed || !id || createReply.isPending) return;
    try {
      await createReply.mutateAsync({ postId: id, body: trimmed });
      setReplyText("");
      await detailQuery.refetch();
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
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Post</Text>
        <View style={{ width: 24 }} />
      </View>

      {detailQuery.isLoading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : !post ? (
        <View style={styles.centered}>
          <Text style={[styles.emptyText, { color: colors.textTertiary }]}>Post not found.</Text>
        </View>
      ) : (
        <>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <RefreshControl
                refreshing={detailQuery.isRefetching}
                onRefresh={() => void detailQuery.refetch()}
                tintColor={colors.primary}
                colors={[colors.primary]}
              />
            }
          >
            {/* Full post */}
            <View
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
                      { color: post.type === "BOOST_REQUEST" ? "#C8A96E" : colors.primary },
                    ]}
                  >
                    {post.type === "BOOST_REQUEST" ? "BOOST" : "WIN"}
                  </Text>
                </View>
              </View>

              <Text style={[styles.postBody, { color: colors.textPrimary }]}>{post.body}</Text>

              <View style={styles.detailFooter}>
                {post.domain ? (
                  <Text style={[styles.postDomain, { color: colors.textTertiary }]}>
                    {post.domain}
                  </Text>
                ) : (
                  <View />
                )}
                <ReactionBar postId={post.id} reactions={post.reactions} />
              </View>
            </View>

            {/* Replies header */}
            <Text style={[styles.sectionLabel, { color: colors.textTertiary }]}>
              REPLIES ({totalReplies})
            </Text>

            {replies.length === 0 ? (
              <Text style={[styles.emptyText, { color: colors.textTertiary }]}>
                No replies yet — be the first to encourage them.
              </Text>
            ) : (
              replies.map((r) => (
                <View
                  key={r.id}
                  style={[
                    styles.replyCard,
                    { backgroundColor: colors.cardBackground, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.replyAuthor, { color: colors.textSecondary }]}>
                    {r.authorName} · {timeAgo(r.createdAt)}
                  </Text>
                  <Text style={[styles.replyBody, { color: colors.textPrimary }]}>{r.body}</Text>
                </View>
              ))
            )}

            {detailQuery.hasNextPage && (
              <TouchableOpacity
                style={[
                  styles.loadMoreBtn,
                  { backgroundColor: colors.cardBackgroundLight, borderColor: colors.border },
                ]}
                onPress={() => detailQuery.fetchNextPage()}
                disabled={detailQuery.isFetchingNextPage}
              >
                {detailQuery.isFetchingNextPage ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Text style={[styles.loadMoreText, { color: colors.primary }]}>
                    Load more replies ({totalReplies - replies.length} remaining)
                  </Text>
                )}
              </TouchableOpacity>
            )}
          </ScrollView>

          {/* Reply composer */}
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
            <TextInput
              style={[
                styles.replyInput,
                {
                  backgroundColor: colors.cardBackground,
                  borderColor: colors.border,
                  color: colors.textPrimary,
                },
              ]}
              placeholder="Write an encouraging reply..."
              placeholderTextColor={colors.textTertiary}
              value={replyText}
              onChangeText={setReplyText}
              maxLength={500}
              multiline
            />
            <TouchableOpacity
              style={[
                styles.sendBtn,
                {
                  backgroundColor: replyText.trim() ? colors.primary : colors.cardBackgroundLight,
                },
              ]}
              onPress={handleSendReply}
              disabled={!replyText.trim() || createReply.isPending}
            >
              <Ionicons
                name="send"
                size={16}
                color={replyText.trim() ? colors.background : colors.textTertiary}
              />
            </TouchableOpacity>
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.xxl,
    paddingVertical: Spacing.lg,
  },
  headerTitle: { ...Typography.title3 },
  scroll: { paddingHorizontal: Spacing.xxl, paddingBottom: 24, gap: Spacing.sm },
  postCard: { padding: Spacing.lg, gap: Spacing.xs, marginBottom: Spacing.sm },
  postHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  postMeta: { flexDirection: "row", alignItems: "center", gap: 8 },
  author: { fontSize: 14, fontWeight: "600" },
  time: { fontSize: 12 },
  typeBadge: { borderRadius: 5, paddingHorizontal: 7, paddingVertical: 2 },
  typeBadgeText: { fontSize: 10, fontWeight: "700", letterSpacing: 0.5 },
  postBody: { ...Typography.body2, lineHeight: 21, marginTop: 4 },
  postDomain: { fontSize: 11, fontWeight: "600", marginTop: 4 },
  detailFooter: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  sectionLabel: { ...Typography.body3, letterSpacing: 0.8, marginBottom: 2 },
  emptyText: { ...Typography.body2, paddingVertical: Spacing.md },
  replyCard: {
    borderWidth: 1,
    borderRadius: 10,
    padding: Spacing.md,
    gap: 4,
  },
  replyAuthor: { fontSize: 12, fontWeight: "600" },
  replyBody: { ...Typography.body2, lineHeight: 20 },
  loadMoreBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: Spacing.xs,
  },
  loadMoreText: { fontSize: 13, fontWeight: "600" },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
  },
  replyInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    maxHeight: 100,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
});
