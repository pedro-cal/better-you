import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/src/lib/apiClient";
import type { ApiGoal, GoalState, CreateGoalInput } from "@better-you/shared";

interface CreateGoalResult {
  goal: ApiGoal;
  overload: { utilization: number; recommendedState: string };
}

export function useCreateGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: CreateGoalInput) =>
      apiFetch<CreateGoalResult>("/api/goals", {
        method: "POST",
        body: JSON.stringify(vars),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["goals"] }),
  });
}

export function useTransitionGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, to }: { id: string; to: GoalState }) =>
      apiFetch<ApiGoal>(`/api/goals/${id}/transition`, {
        method: "POST",
        body: JSON.stringify({ to }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["goals"] }),
  });
}

export function useResetGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      startDate,
      targetDate,
      reason,
    }: {
      id: string;
      startDate?: string;
      targetDate?: string | null;
      reason?: string;
    }) =>
      apiFetch<{ goal: ApiGoal }>(`/api/goals/${id}/reset`, {
        method: "POST",
        body: JSON.stringify({ startDate, targetDate, reason }),
      }),
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: ["goals"] });
      qc.invalidateQueries({ queryKey: ["goals", id, "checkins"] });
    },
  });
}
