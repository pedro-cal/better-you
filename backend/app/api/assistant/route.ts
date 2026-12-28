import { NextResponse } from 'next/server';
import { GoogleGenAI, Type, type FunctionDeclaration, type Content, type Part } from '@google/genai';
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { LifeDomain } from '@better-you/shared';
import { db } from '@/src/db';
import { activitySignals, checkins, goals, paths, steps } from '@/src/db/schema';
import { withAuth } from '@/lib/withAuth';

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
});

const MODEL = 'gemini-2.5-flash';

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
    description: 'Create a new goal for the user.',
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
      },
      required: ['title', 'domain'],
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

      return {
        output: { goal: created },
        action: { tool: name, summary: `Created goal "${created.title}" (${domain})`, ok: true },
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
        .select({ stepId: steps.id, title: steps.title, domain: goals.domain })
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

  const { message, audioBase64, audioMimeType, history = [] } = parsed.data;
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
  const systemInstruction = `You are the Better You assistant. Help the user view, create, or update goals and log check-ins using the provided tools. Keep replies concise, warm, and practical. Today is ${today}.`;

  let finalText = '';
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

    const modelParts: Part[] = calls.map((call) => ({ functionCall: call }));
    contents.push({ role: 'model', parts: modelParts });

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
    },
  });
});
