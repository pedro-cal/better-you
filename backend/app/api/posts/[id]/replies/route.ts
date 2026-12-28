import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { CreateReplySchema } from '@better-you/shared';
import { db } from '@/src/db';
import { activitySignals, postReplies, posts, users } from '@/src/db/schema';
import { withAuth } from '@/lib/withAuth';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: postId } = await params;
  return withAuth(async (request, { userId }) => {
    const body = await request.json().catch(() => null);
    const parsed = CreateReplySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.message }, { status: 400 });
    }

    const [post] = await db
      .select({ id: posts.id, domain: posts.domain })
      .from(posts)
      .where(eq(posts.id, postId))
      .limit(1);

    if (!post) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    const created = await db.transaction(async (tx) => {
      const [reply] = await tx
        .insert(postReplies)
        .values({
          postId,
          userId,
          body: parsed.data.body.trim(),
        })
        .returning();

      await tx.insert(activitySignals).values({
        userId,
        domain: post.domain,
        type: 'reply',
        summary: `Someone offered encouragement${post.domain ? ` in ${post.domain}` : ''}`,
      });

      const [user] = await tx
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      return {
        ...reply,
        authorName: user?.name ?? 'Member',
        createdAt: reply.createdAt.toISOString(),
      };
    });

    return NextResponse.json({ data: created }, { status: 201 });
  })(req);
}
