import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/src/lib/apiClient";
import type {
  ApiActivitySignal,
  ApiPost,
  ApiReactionSummary,
  ApiReply,
  LifeDomain,
  ReactionEmoji,
} from "@better-you/shared";

export interface PostDetailPage {
  post: Omit<ApiPost, "replies">;
  replies: ApiReply[];
  totalReplies: number;
  hasMore: boolean;
}

const REPLIES_PAGE_SIZE = 10;

export function usePostDetail(postId: string) {
  return useInfiniteQuery({
    queryKey: ["community", "post", postId],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      apiFetch<PostDetailPage>(
        `/api/posts/${postId}?limit=${REPLIES_PAGE_SIZE}&offset=${pageParam}`,
      ).then((r) => r.data),
    getNextPageParam: (lastPage, allPages) => {
      if (!lastPage.hasMore) return undefined;
      return allPages.reduce((sum, p) => sum + p.replies.length, 0);
    },
    enabled: !!postId,
  });
}

export function useCommunityPosts(type?: "BOOST_REQUEST" | "PROGRESS_SHARE") {
  return useQuery({
    queryKey: ["community", "posts", type ?? "all"],
    queryFn: () => {
      const qs = type ? `?type=${type}` : "";
      return apiFetch<ApiPost[]>(`/api/posts${qs}`).then((r) => r.data);
    },
  });
}

export function useActivitySignals(limit = 1) {
  return useQuery({
    queryKey: ["community", "signals", limit],
    queryFn: () =>
      apiFetch<ApiActivitySignal[]>(`/api/activity-signals?limit=${limit}`).then((r) => r.data),
    refetchInterval: 60_000,
  });
}

export function useCreatePost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: {
      type: "BOOST_REQUEST" | "PROGRESS_SHARE";
      domain?: LifeDomain;
      body: string;
      anonymous?: boolean;
    }) =>
      apiFetch<ApiPost>("/api/posts", {
        method: "POST",
        body: JSON.stringify(vars),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["community"] });
    },
  });
}

export function useCreateReply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { postId: string; body: string }) =>
      apiFetch<ApiReply>(`/api/posts/${vars.postId}/replies`, {
        method: "POST",
        body: JSON.stringify({ body: vars.body }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["community"] });
    },
  });
}

export function useToggleReaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { postId: string; emoji: ReactionEmoji }) =>
      apiFetch<{
        postId: string;
        emoji: ReactionEmoji;
        reacted: boolean;
        reactions: ApiReactionSummary[];
      }>(`/api/posts/${vars.postId}/reactions`, {
        method: "POST",
        body: JSON.stringify({ emoji: vars.emoji }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["community"] });
    },
  });
}
