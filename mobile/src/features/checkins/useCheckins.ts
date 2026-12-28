import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/src/lib/apiClient";
import { useGoals, type ApiGoal } from "@/src/features/goals/useGoals";
import type { ApiStep, ApiCheckin, Step } from "@better-you/shared";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function todayLocalISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function isScheduledToday(step: ApiStep, todayWeekday: string): boolean {
  if (!step.allowedWeekdays || step.allowedWeekdays.length === 0) return true;
  return step.allowedWeekdays.some((d) => d.toLowerCase() === todayWeekday.toLowerCase());
}

function toStepStatus(status: ApiCheckin["status"]): Step["status"] {
  if (status === "done") return "DONE";
  if (status === "skipped") return "SKIPPED";
  return "TODO";
}

export function useCheckins() {
  const goalsQuery = useGoals();
  const activeGoals = (goalsQuery.data ?? []).filter((g) => g.state === "active");

  return useQuery({
    queryKey: ["today-steps", activeGoals.map((g) => g.id)],
    queryFn: async (): Promise<Step[]> => {
      const today = todayLocalISO();
      const todayWeekday = WEEKDAYS[new Date().getDay()];

      const [stepsPerGoal, checkinsResult] = await Promise.all([
        Promise.all(
          activeGoals.map((g: ApiGoal) =>
            apiFetch<ApiStep[]>(`/api/goals/${g.id}/steps`).then((r) =>
              r.data.map((s) => ({ ...s, goalTitle: g.title })),
            ),
          ),
        ),
        apiFetch<ApiCheckin[]>(`/api/checkins?dateFrom=${today}&dateTo=${today}`).then(
          (r) => r.data,
        ),
      ]);

      const allSteps = stepsPerGoal.flat().filter((step) => isScheduledToday(step, todayWeekday));
      const checkinsByStepId = new Map(checkinsResult.map((c) => [c.stepId, c]));

      return allSteps.map((step): Step => {
        const checkin = checkinsByStepId.get(step.id);
        return {
          id: step.id,
          title: step.title,
          goalTitle: (step as ApiStep & { goalTitle?: string }).goalTitle,
          duration: step.estimatedMinutes ? `${step.estimatedMinutes}m` : undefined,
          status: checkin ? toStepStatus(checkin.status) : "TODO",
        };
      });
    },
    enabled: !goalsQuery.isLoading,
    placeholderData: [],
  });
}
