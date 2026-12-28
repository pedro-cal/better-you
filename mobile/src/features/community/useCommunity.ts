import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/src/lib/apiClient";
import type { ApiActivitySignal, ApiPost, ApiReply, LifeDomain } from "@better-you/shared";

export function useCommunityPosts(type?: "BOOST_REQUEST" | "PROGRESS_SHARE") {
  return useQuery({
    queryKey: ["community", "posts", type ?? "all"],
    queryFn: () => {
      const qs = type ? `?type=${type}` : "";
      return apiFetch<ApiPost[]>(`/api/posts${qs}`).then((r) => r.data);
    },
  });
}

export function useActivitySignals(limit = 15) {
  return useQuery({
    queryKey: ["community", "signals", limit],
    queryFn: () =>
      apiFetch<ApiActivitySignal[]>(`/api/activity-signals?limit=${limit}`).then((r) => r.data),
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
