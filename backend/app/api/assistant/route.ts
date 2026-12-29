import { NextResponse } from 'next/server';
import { GoogleGenAI, Type, type FunctionDeclaration, type Content, type Part } from '@google/genai';
import { and, eq, inArray, notInArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { LifeDomain } from '@better-you/shared';
import { db } from '@/src/db';
import { activitySignals, checkins, goals, paths, steps } from '@/src/db/schema';
import { withAuth } from '@/lib/withAuth';

const PendingActionInputSchema = z.object({
  tool: z.enum(['createGoal', 'addSteps', 'updateGoal', 'logCheckin']),
  args: z.record(z.string(), z.unknown()),
});

const AssistantRequestSchema = z.object({
  message: z.string().max(4000).optional(),
  audioBase64: z.string().max(15_000_000).optional(),
  audioMimeType: z.string().max(100).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'model']),
        text: z.string().max(4000),
      }),
    )
    .max(20)
    .optional(),
  confirmActions: z.array(PendingActionInputSchema).max(20).optional(),
});

const MODEL = 'gemini-3.5-flash-lite';

const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'listGoals',
    description: 'List the authenticated user goals and their steps.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        state: {
          type: Type.STRING,
          description: 'Optional goal state filter: draft, queued, active, paused, completed.',
        },
      },
    },
  },
  {
    name: 'createGoal',
    description:
      'Create a new goal for the user, optionally with ordered steps (e.g. a sequence of books, milestones, or habits).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Short goal title.' },
        domain: {
          type: Type.STRING,
          description: 'One of BODY, MIND, SOCIAL, WORK, MONEY, SERVICE, SPIRITUALITY.',
        },
        intent: { type: Type.STRING, description: 'Optional why/intent.' },
        startDate: { type: Type.STRING, description: 'Optional YYYY-MM-DD start date.' },
        targetDate: { type: Type.STRING, description: 'Optional YYYY-MM-DD target date.' },
        steps: {
          type: Type.ARRAY,
          description:
            'Optional ordered list of steps for this goal. Use type "one_time" for items done once (e.g. reading each book), "recurring" for ongoing habits.',
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Step title.' },
              type: { type: Type.STRING, description: '"one_time" or "recurring".' },
              estimatedMinutes: { type: Type.NUMBER, description: 'Optional minutes estimate.' },
            },
            required: ['title'],
          },
        },
      },
      required: ['title', 'domain'],
    },
  },
  {
    name: 'addSteps',
    description: 'Add one or more ordered steps to an existing goal by its UUID.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        goalId: { type: Type.STRING, description: 'Goal UUID.' },
        steps: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Step title.' },
              type: { type: Type.STRING, description: '"one_time" or "recurring".' },
              estimatedMinutes: { type: Type.NUMBER, description: 'Optional minutes estimate.' },
            },
            required: ['title'],
          },
        },
      },
      required: ['goalId', 'steps'],
    },
  },
  {
    name: 'updateGoal',
    description: 'Update an existing goal by its UUID.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        goalId: { type: Type.STRING, description: 'Goal UUID.' },
        title: { type: Type.STRING },
        intent: { type: Type.STRING },
        state: {
          type: Type.STRING,
          description: 'Optional new state: draft, queued, active, paused, completed, abandoned.',
        },
        startDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
        targetDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
      },
      required: ['goalId'],
    },
  },
  {
    name: 'logCheckin',
    description: 'Log a check-in for a specific step UUID on a given date.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        stepId: { type: Type.STRING, description: 'Step UUID.' },
        date: { type: Type.STRING, description: 'Date in YYYY-MM-DD (defaults to today).' },
        status: { type: Type.STRING, description: 'done or skipped.' },
        logText: { type: Type.STRING, description: 'Optional short note.' },
      },
      required: ['stepId', 'status'],
    },
  },
];

interface ActionResult {
  tool: string;
  summary: string;
  ok: boolean;
}

interface PendingAction {
  tool: 'createGoal' | 'addSteps' | 'updateGoal' | 'logCheckin';
  summary: string;
  details?: string[];
  args: Record<string, unknown>;
}

interface ParsedStepArg {
  title: string;
  type: 'one_time' | 'recurring';
  estimatedMinutes: number | null;
}

const MUTATING_TOOLS = new Set(['createGoal', 'addSteps', 'updateGoal', 'logCheckin']);

function parseStepArgs(raw: unknown): ParsedStepArg[] {
  if (!Array.isArray(raw)) return [];
  const result: ParsedStepArg[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const title = String(obj.title ?? '').trim();
    if (!title) continue;
    const type = obj.type === 'recurring' ? 'recurring' : 'one_time';
    const estimatedMinutes =
      typeof obj.estimatedMinutes === 'number' && obj.estimatedMinutes > 0
        ? Math.round(obj.estimatedMinutes)
        : null;
    result.push({ title, type, estimatedMinutes });
  }
  return result;
}

function describePendingAction(
  tool: 'createGoal' | 'addSteps' | 'updateGoal' | 'logCheckin',
  args: Record<string, unknown>,
): PendingAction {
  if (tool === 'createGoal') {
    const title = String(args.title ?? '').trim() || 'Untitled goal';
    const rawDomain = String(args.domain ?? 'BODY').toUpperCase();
    const domain = VALID_DOMAINS.has(rawDomain) ? rawDomain : 'BODY';
    const stepList = parseStepArgs(args.steps);
    const details = stepList.map((s, idx) => `${idx + 1}. ${s.title}`);
    const stepNote = stepList.length > 0 ? ` with ${stepList.length} step(s)` : '';
    return {
      tool,
      summary: `Create goal "${title}" (${domain})${stepNote}`,
      details: details.length > 0 ? details : undefined,
      args,
    };
  }
  if (tool === 'addSteps') {
    const stepList = parseStepArgs(args.steps);
    return {
      tool,
      summary: `Add ${stepList.length} step(s) to existing goal`,
      details: stepList.map((s, idx) => `${idx + 1}. ${s.title}`),
      args,
    };
  }
  if (tool === 'updateGoal') {
    const changes: string[] = [];
    if (typeof args.title === 'string') changes.push(`title → "${args.title}"`);
    if (typeof args.state === 'string') changes.push(`state → ${args.state}`);
    if (typeof args.startDate === 'string') changes.push(`start → ${args.startDate}`);
    if (typeof args.targetDate === 'string') changes.push(`target → ${args.targetDate}`);
    return {
      tool,
      summary: `Update goal${changes.length > 0 ? `: ${changes.join(', ')}` : ''}`,
      args,
    };
  }
  const status = args.status === 'skipped' ? 'skipped' : 'done';
  const date = typeof args.date === 'string' ? args.date : new Date().toISOString().slice(0, 10);
  return {
    tool,
    summary: `Log "${status}" check-in (${date})`,
    args,
  };
}

async function insertStepsIdempotently(
  goalId: string,
  stepList: ParsedStepArg[],
): Promise<{ added: number; skipped: number }> {
  if (stepList.length === 0) return { added: 0, skipped: 0 };

  let [path] = await db
    .select({ id: paths.id })
    .from(paths)
    .where(eq(paths.goalId, goalId))
    .limit(1);

  if (!path) {
    [path] = await db.insert(paths).values({ goalId }).returning({ id: paths.id });
  }

  const existingSteps = await db
    .select({ title: steps.title, order: steps.order })
    .from(steps)
    .where(eq(steps.pathId, path.id));

  const existingTitles = new Set(existingSteps.map((s) => s.title.trim().toLowerCase()));
  let nextOrder =
    existingSteps.length > 0 ? Math.max(...existingSteps.map((s) => s.order)) + 1 : 0;

  let added = 0;
  let skipped = 0;
  for (const s of stepList) {
    const key = s.title.toLowerCase();
    if (existingTitles.has(key)) {
      skipped++;
      continue;
    }
    await db.insert(steps).values({
      pathId: path.id,
      title: s.title,
      type: s.type,
      source: 'user',
      estimatedMinutes: s.estimatedMinutes,
      order: nextOrder++,
    });
    existingTitles.add(key);
    added++;
  }

  return { added, skipped };
}

const VALID_DOMAINS = new Set<string>([
  'BODY',
  'MIND',
  'SOCIAL',
  'WORK',
  'MONEY',
  'SERVICE',
  'SPIRITUALITY',
]);

async function executeTool(
  userId: string,
  name: string,
  args: Record<string, unknown>,
): Promise<{ output: Record<string, unknown>; action: ActionResult }> {
  try {
    if (name === 'listGoals') {
      const stateFilter = typeof args.state === 'string' ? args.state : undefined;
      const conds = [eq(goals.userId, userId)];
      if (stateFilter) conds.push(eq(goals.state, stateFilter));
      const userGoals = await db.select().from(goals).where(and(...conds));

      const goalIds = userGoals.map((g) => g.id);
      const goalPaths =
        goalIds.length > 0
          ? await db.select().from(paths).where(inArray(paths.goalId, goalIds))
          : [];
      const pathIds = goalPaths.map((p) => p.id);
      const allSteps =
        pathIds.length > 0
          ? await db.select().from(steps).where(inArray(steps.pathId, pathIds))
          : [];

      const pathToGoal = new Map(goalPaths.map((p) => [p.id, p.goalId]));
      const stepsByGoal = new Map<string, typeof allSteps>();
      for (const s of allSteps) {
        const gId = pathToGoal.get(s.pathId);
        if (!gId) continue;
        const list = stepsByGoal.get(gId) ?? [];
        list.push(s);
        stepsByGoal.set(gId, list);
      }

      const data = userGoals.map((g) => ({
        id: g.id,
        title: g.title,
        domain: g.domain,
        state: g.state,
        startDate: g.startDate,
        targetDate: g.targetDate,
        steps: (stepsByGoal.get(g.id) ?? []).map((s) => ({
          id: s.id,
          title: s.title,
          type: s.type,
          allowedWeekdays: s.allowedWeekdays,
          rotationGroup: s.rotationGroup,
          rotationOrder: s.rotationOrder,
        })),
      }));

      return {
        output: { goals: data },
        action: { tool: name, summary: `Listed ${data.length} goal(s)`, ok: true },
      };
    }

    if (name === 'createGoal') {
      const title = String(args.title ?? '').trim();
      const rawDomain = String(args.domain ?? 'BODY').toUpperCase();
      const domain = (VALID_DOMAINS.has(rawDomain) ? rawDomain : 'BODY') as LifeDomain;
      if (!title) {
        return {
          output: { error: 'Title is required' },
          action: { tool: name, summary: 'Create goal failed (missing title)', ok: false },
        };
      }

      const [existing] = await db
        .select()
        .from(goals)
        .where(
          and(
            eq(goals.userId, userId),
            eq(goals.domain, domain),
            sql`lower(trim(${goals.title})) = ${title.toLowerCase()}`,
            notInArray(goals.state, ['abandoned', 'archived']),
          ),
        )
        .limit(1);

      const stepList = parseStepArgs(args.steps);

      if (existing) {
        const { added } = await insertStepsIdempotently(existing.id, stepList);
        const extra = added > 0 ? ` and added ${added} new step(s)` : '';
        return {
          output: { goal: existing, alreadyExists: true, stepsAdded: added },
          action: {
            tool: name,
            summary: `Goal "${existing.title}" already exists (skipped duplicate)${extra}`,
            ok: true,
          },
        };
      }

      const [created] = await db
        .insert(goals)
        .values({
          userId,
          title,
          domain,
          state: 'active',
          intent: typeof args.intent === 'string' ? args.intent : null,
          startDate: typeof args.startDate === 'string' ? args.startDate : null,
          targetDate: typeof args.targetDate === 'string' ? args.targetDate : null,
        })
        .returning();

      const { added } = await insertStepsIdempotently(created.id, stepList);
      const stepNote = added > 0 ? ` with ${added} step(s)` : '';

      return {
        output: { goal: created, stepsAdded: added },
        action: {
          tool: name,
          summary: `Created goal "${created.title}" (${domain})${stepNote}`,
          ok: true,
        },
      };
    }

    if (name === 'addSteps') {
      const goalId = String(args.goalId ?? '');
      const stepList = parseStepArgs(args.steps);
      if (stepList.length === 0) {
        return {
          output: { error: 'No valid steps provided' },
          action: { tool: name, summary: 'Add steps failed (empty list)', ok: false },
        };
      }

      const [existing] = await db
        .select({ id: goals.id, title: goals.title })
        .from(goals)
        .where(and(eq(goals.id, goalId), eq(goals.userId, userId)))
        .limit(1);

      if (!existing) {
        return {
          output: { error: 'Goal not found' },
          action: { tool: name, summary: 'Add steps failed (goal not found)', ok: false },
        };
      }

      const { added, skipped } = await insertStepsIdempotently(existing.id, stepList);
      const skipNote = skipped > 0 ? `, skipped ${skipped} duplicate(s)` : '';
      return {
        output: { added, skipped },
        action: {
          tool: name,
          summary: `Added ${added} step(s) to "${existing.title}"${skipNote}`,
          ok: true,
        },
      };
    }

    if (name === 'updateGoal') {
      const goalId = String(args.goalId ?? '');
      const [existing] = await db
        .select()
        .from(goals)
        .where(and(eq(goals.id, goalId), eq(goals.userId, userId)))
        .limit(1);

      if (!existing) {
        return {
          output: { error: 'Goal not found' },
          action: { tool: name, summary: 'Update goal failed (not found)', ok: false },
        };
      }

      const updates: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof args.title === 'string' && args.title.trim()) updates.title = args.title.trim();
      if (typeof args.intent === 'string') updates.intent = args.intent;
      if (typeof args.state === 'string') updates.state = args.state;
      if (typeof args.startDate === 'string') updates.startDate = args.startDate;
      if (typeof args.targetDate === 'string') updates.targetDate = args.targetDate;

      const [updated] = await db
        .update(goals)
        .set(updates)
        .where(eq(goals.id, goalId))
        .returning();

      return {
        output: { goal: updated },
        action: { tool: name, summary: `Updated goal "${updated.title}"`, ok: true },
      };
    }

    if (name === 'logCheckin') {
      const stepId = String(args.stepId ?? '');
      const status = args.status === 'skipped' ? 'skipped' : 'done';
      const date =
        typeof args.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.date)
          ? args.date
          : new Date().toISOString().slice(0, 10);

      const [owned] = await db
        .select({
          stepId: steps.id,
          type: steps.type,
          title: steps.title,
          domain: goals.domain,
        })
        .from(steps)
        .innerJoin(paths, eq(paths.id, steps.pathId))
        .innerJoin(goals, and(eq(goals.id, paths.goalId), eq(goals.userId, userId)))
        .where(eq(steps.id, stepId))
        .limit(1);

      if (!owned) {
        return {
          output: { error: 'Step not found' },
          action: { tool: name, summary: 'Check-in failed (step not found)', ok: false },
        };
      }

      const existing = await db
        .select()
        .from(checkins)
        .where(and(eq(checkins.stepId, stepId), eq(checkins.date, date)))
        .limit(1);

      if (existing.length > 0) {
        return {
          output: { checkin: existing[0], alreadyExists: true },
          action: {
            tool: name,
            summary: `Check-in already exists for "${owned.title}" on ${date}`,
            ok: true,
          },
        };
      }

      if (owned.type === 'one_time' && status === 'done') {
        const [alreadyDone] = await db
          .select()
          .from(checkins)
          .where(and(eq(checkins.stepId, stepId), eq(checkins.status, 'done')))
          .limit(1);

        if (alreadyDone) {
          return {
            output: { checkin: alreadyDone, alreadyExists: true },
            action: {
              tool: name,
              summary: `"${owned.title}" was already completed on ${alreadyDone.date}`,
              ok: true,
            },
          };
        }
      }

      const [created] = await db
        .insert(checkins)
        .values({
          stepId,
          date,
          status,
          logText: typeof args.logText === 'string' ? args.logText : null,
        })
        .returning();

      if (status === 'done') {
        await db.insert(activitySignals).values({
          userId,
          domain: owned.domain,
          type: 'checkin',
          summary: `Someone completed a step in ${owned.domain}`,
        });
      }

      return {
        output: { checkin: created },
        action: {
          tool: name,
          summary: `Logged ${status} for "${owned.title}" (${date})`,
          ok: true,
        },
      };
    }

    return {
      output: { error: `Unknown tool: ${name}` },
      action: { tool: name, summary: `Unknown tool ${name}`, ok: false },
    };
  } catch (err) {
    return {
      output: { error: err instanceof Error ? err.message : 'Tool error' },
      action: { tool: name, summary: `${name} failed`, ok: false },
    };
  }
}

export const POST = withAuth(async (req, { userId }) => {
  const body = await req.json().catch(() => null);
  const parsed = AssistantRequestSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.message }, { status: 400 });
  }

  const { message, audioBase64, audioMimeType, history = [], confirmActions } = parsed.data;

  // Execute user-confirmed pending actions directly without re-calling Gemini
  if (confirmActions && confirmActions.length > 0) {
    const actions: ActionResult[] = [];
    for (const pending of confirmActions) {
      const { action } = await executeTool(userId, pending.tool, pending.args);
      actions.push(action);
    }
    const okCount = actions.filter((a) => a.ok).length;
    return NextResponse.json({
      data: {
        configured: true,
        reply:
          okCount === actions.length
            ? 'Done! I completed the confirmed action(s).'
            : 'Completed with some issues — see the summary below.',
        actions,
        pendingActions: [],
      },
    });
  }

  if (!message?.trim() && !audioBase64) {
    return NextResponse.json({ error: 'Provide a message or audio clip' }, { status: 400 });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({
      data: {
        configured: false,
        reply:
          'The AI assistant is ready, but GEMINI_API_KEY is not configured on the backend yet. Add it to backend/.env and restart the server to enable text and voice actions.',
        actions: [],
      },
    });
  }

  const ai = new GoogleGenAI({ apiKey });
  const today = new Date().toISOString().slice(0, 10);

  const contents: Content[] = history.map((h) => ({
    role: h.role,
    parts: [{ text: h.text }],
  }));

  const userParts: Part[] = [];
  if (audioBase64) {
    userParts.push({
      inlineData: {
        mimeType: audioMimeType ?? 'audio/m4a',
        data: audioBase64,
      },
    });
  }
  if (message?.trim()) {
    userParts.push({ text: message.trim() });
  } else if (audioBase64) {
    userParts.push({ text: 'Listen to the audio and help the user with their Better You goals.' });
  }

  contents.push({ role: 'user', parts: userParts });

  const actions: ActionResult[] = [];
  const pendingActions: PendingAction[] = [];
  const systemInstruction = `You are the Better You assistant. Help the user view, create, or update goals, add steps, and log check-ins using the provided tools. When the user lists items to accomplish in order (like books to read or milestones), pass them as ordered "steps" in createGoal (or addSteps for an existing goal) using type "one_time" for items completed once and "recurring" for ongoing habits. Keep replies concise, warm, and practical. Today is ${today}.`;

  let finalText = '';
  try {
    for (let turn = 0; turn < 3; turn++) {
      const response = await ai.models.generateContent({
        model: MODEL,
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
        },
      });

      const calls = response.functionCalls;
      if (!calls || calls.length === 0) {
        finalText = response.text ?? 'Done.';
        break;
      }

      const mutatingCalls = calls.filter((c) => c.name && MUTATING_TOOLS.has(c.name));
      if (mutatingCalls.length > 0) {
        for (const call of mutatingCalls) {
          const toolName = call.name as PendingAction['tool'];
          const args = (call.args ?? {}) as Record<string, unknown>;
          pendingActions.push(describePendingAction(toolName, args));
        }
        finalText =
          pendingActions.length === 1
            ? 'Please review and confirm this action:'
            : `Please review and confirm these ${pendingActions.length} actions:`;
        break;
      }

      const modelContent = response.candidates?.[0]?.content;
      if (modelContent) {
        contents.push(modelContent);
      } else {
        contents.push({ role: 'model', parts: calls.map((call) => ({ functionCall: call })) });
      }

      const responseParts: Part[] = [];
      for (const call of calls) {
        const toolName = call.name ?? '';
        const args = (call.args ?? {}) as Record<string, unknown>;
        const { output, action } = await executeTool(userId, toolName, args);
        actions.push(action);
        responseParts.push({
          functionResponse: {
            name: toolName,
            response: output,
          },
        });
      }

      contents.push({ role: 'user', parts: responseParts });
    }
  } catch (err) {
    console.error('[assistant] Gemini error:', err);
    return NextResponse.json(
      { error: 'Sorry, the assistant is temporarily unavailable. Please try again in a moment.' },
      { status: 502 },
    );
  }

  if (!finalText) {
    finalText =
      actions.length > 0
        ? actions.map((a) => a.summary).join('\n')
        : 'I processed your request.';
  }

  return NextResponse.json({
    data: {
      configured: true,
      reply: finalText,
      actions,
      pendingActions,
    },
  });
});
