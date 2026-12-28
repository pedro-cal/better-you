import { NextResponse } from 'next/server';
import { desc } from 'drizzle-orm';
import { db } from '@/src/db';
import { activitySignals } from '@/src/db/schema';
import { withAuth } from '@/lib/withAuth';

export const GET = withAuth(async (req) => {
  const { searchParams } = new URL(req.url);
  const limitParam = Number(searchParams.get('limit') ?? '20');
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(1, limitParam), 50) : 20;

  // Ambient signals omit userId so private account details are never exposed
  const rows = await db
    .select({
      id: activitySignals.id,
      domain: activitySignals.domain,
      type: activitySignals.type,
      summary: activitySignals.summary,
      createdAt: activitySignals.createdAt,
    })
    .from(activitySignals)
    .orderBy(desc(activitySignals.createdAt))
    .limit(limit);

  const data = rows.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
  }));

  return NextResponse.json({ data });
});
