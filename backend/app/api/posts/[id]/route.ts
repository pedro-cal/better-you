import { NextRequest, NextResponse } from 'next/server';
import { asc, eq, sql } from 'drizzle-orm';
import { db } from '@/src/db';
import { postReplies, posts, users } from '@/src/db/schema';
import { withAuth } from '@/lib/withAuth';
import { getReactionsByPostIds } from '@/lib/reactions';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: postId } = await params;
  return withAuth(async (request, { userId }) => {
    const { searchParams } = new URL(request.url);
    const limitParam = Number(searchParams.get('limit') ?? '10');
    const offsetParam = Number(searchParams.get('offset') ?? '0');
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(1, limitParam), 50) : 10;
    const offset = Number.isFinite(offsetParam) ? Math.max(0, offsetParam) : 0;

    const [row] = await db
      .select({ post: posts, authorName: users.name })
      .from(posts)
      .innerJoin(users, eq(users.id, posts.userId))
      .where(eq(posts.id, postId))
      .limit(1);

    if (!row) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(postReplies)
      .where(eq(postReplies.postId, postId));

    const [replyRows, reactionsMap] = await Promise.all([
      db
        .select({ reply: postReplies, authorName: users.name })
        .from(postReplies)
        .innerJoin(users, eq(users.id, postReplies.userId))
        .where(eq(postReplies.postId, postId))
        .orderBy(asc(postReplies.createdAt))
        .limit(limit)
        .offset(offset),
      getReactionsByPostIds([postId], userId),
    ]);

    const replies = replyRows.map(({ reply, authorName }) => ({
      id: reply.id,
      postId: reply.postId,
      userId: reply.userId,
      authorName,
      body: reply.body,
      createdAt: reply.createdAt.toISOString(),
    }));

    return NextResponse.json({
      data: {
        post: {
          id: row.post.id,
          userId: row.post.userId,
          authorName: row.post.anonymous ? 'Anonymous' : row.authorName,
          type: row.post.type,
          domain: row.post.domain,
          body: row.post.body,
          anonymous: row.post.anonymous,
          status: row.post.status,
          reactions: reactionsMap.get(postId) ?? [],
          createdAt: row.post.createdAt.toISOString(),
        },
        replies,
        totalReplies: count,
        hasMore: offset + replies.length < count,
      },
    });
  })(req);
}
