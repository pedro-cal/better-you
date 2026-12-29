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
  if (!step.allowedWeekdays || step.allowedWeekdays.length === 0) {
    if (step.rotationGroup) return true;
    return step.type !== "one_time";
  }
  return step.allowedWeekdays.some((d) => d.toLowerCase() === todayWeekday.toLowerCase());
}

function toStepStatus(status: ApiCheckin["status"]): Step["status"] {
  if (status === "done") return "DONE";
  if (status === "skipped") return "SKIPPED";
  return "TODO";
}

function filterRotationSteps<T extends ApiStep & { goalId: string }>(
  allSteps: T[],
  recentCheckins: ApiCheckin[],
  todayCheckinsByStep: Map<string, ApiCheckin>,
): T[] {
  const groups = new Map<string, T[]>();
  const nonRotated: T[] = [];

  for (const step of allSteps) {
    if (step.rotationGroup) {
      const key = `${step.goalId}:${step.rotationGroup}`;
      const list = groups.get(key) ?? [];
      list.push(step);
      groups.set(key, list);
    } else {
      nonRotated.push(step);
    }
  }

  const picked: T[] = [...nonRotated];

  for (const groupSteps of groups.values()) {
    const sorted = [...groupSteps].sort(
      (a, b) => (a.rotationOrder ?? a.order) - (b.rotationOrder ?? b.order),
    );

    const doneToday = sorted.find((s) => todayCheckinsByStep.has(s.id));
    if (doneToday) {
      picked.push(doneToday);
      continue;
    }

    const groupIds = new Set(sorted.map((s) => s.id));
    const latestDone = recentCheckins
      .filter((c) => c.status === "done" && groupIds.has(c.stepId))
      .sort((a, b) => b.date.localeCompare(a.date))[0];

    if (!latestDone) {
      picked.push(sorted[0]);
    } else {
      const lastIdx = sorted.findIndex((s) => s.id === latestDone.stepId);
      const nextIdx = lastIdx >= 0 ? (lastIdx + 1) % sorted.length : 0;
      picked.push(sorted[nextIdx]);
    }
  }

  return picked;
}

export function useCheckins() {
  const goalsQuery = useGoals();
  const activeGoals = (goalsQuery.data ?? []).filter((g) => g.state === "active");

  return useQuery({
    queryKey: ["today-steps", activeGoals.map((g) => g.id)],
    queryFn: async (): Promise<Step[]> => {
      const today = todayLocalISO();
      const todayWeekday = WEEKDAYS[new Date().getDay()];

      const [stepsPerGoal, checkinsResult, allCheckinsResult] = await Promise.all([
        Promise.all(
          activeGoals.map((g: ApiGoal) =>
            apiFetch<ApiStep[]>(`/api/goals/${g.id}/steps`).then((r) =>
              r.data.map((s) => ({ ...s, goalId: g.id, goalTitle: g.title })),
            ),
          ),
        ),
        apiFetch<ApiCheckin[]>(`/api/checkins?dateFrom=${today}&dateTo=${today}`).then(
          (r) => r.data,
        ),
        apiFetch<ApiCheckin[]>(`/api/checkins`).then((r) => r.data),
      ]);

      const checkinsByStepId = new Map(checkinsResult.map((c) => [c.stepId, c]));
      const completedPriorDayStepIds = new Set(
        allCheckinsResult
          .filter((c) => c.status === "done" && c.date !== today)
          .map((c) => c.stepId),
      );
      const scheduledSteps = stepsPerGoal
        .flat()
        .filter((step) => isScheduledToday(step, todayWeekday))
        .filter((step) => {
          if (step.type !== "one_time") return true;
          if (checkinsByStepId.has(step.id)) return true;
          return !completedPriorDayStepIds.has(step.id);
        });
      const visibleSteps = filterRotationSteps(scheduledSteps, allCheckinsResult, checkinsByStepId);

      return visibleSteps.map((step): Step => {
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
