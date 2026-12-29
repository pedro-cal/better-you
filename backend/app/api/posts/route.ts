import { NextResponse } from 'next/server';
import { desc, eq, inArray } from 'drizzle-orm';
import { CreatePostSchema } from '@better-you/shared';
import type { LifeDomain } from '@better-you/shared';
import { db } from '@/src/db';
import { activitySignals, postReplies, posts, users } from '@/src/db/schema';
import { withAuth } from '@/lib/withAuth';
import { getReactionsByPostIds } from '@/lib/reactions';

export const GET = withAuth(async (req, { userId }) => {
  const { searchParams } = new URL(req.url);
  const typeFilter = searchParams.get('type');
  const domainFilter = searchParams.get('domain');

  const rows = await db
    .select({
      post: posts,
      authorName: users.name,
    })
    .from(posts)
    .innerJoin(users, eq(users.id, posts.userId))
    .orderBy(desc(posts.createdAt))
    .limit(50);

  const filtered = rows.filter(({ post }) => {
    if (typeFilter && post.type !== typeFilter) return false;
    if (domainFilter && post.domain !== domainFilter) return false;
    return true;
  });

  if (filtered.length === 0) {
    return NextResponse.json({ data: [] });
  }

  const postIds = filtered.map((r) => r.post.id);
  const [replyRows, reactionsByPost] = await Promise.all([
    db
      .select({
        reply: postReplies,
        authorName: users.name,
      })
      .from(postReplies)
      .innerJoin(users, eq(users.id, postReplies.userId))
      .where(inArray(postReplies.postId, postIds))
      .orderBy(postReplies.createdAt),
    getReactionsByPostIds(postIds, userId),
  ]);

  const repliesByPost = new Map<
    string,
    Array<{
      id: string;
      postId: string;
      userId: string;
      authorName: string;
      body: string;
      createdAt: string;
    }>
  >();

  for (const { reply, authorName } of replyRows) {
    const list = repliesByPost.get(reply.postId) ?? [];
    list.push({
      id: reply.id,
      postId: reply.postId,
      userId: reply.userId,
      authorName,
      body: reply.body,
      createdAt: reply.createdAt.toISOString(),
    });
    repliesByPost.set(reply.postId, list);
  }

  const result = filtered.map(({ post, authorName }) => ({
    id: post.id,
    userId: post.userId,
    authorName: post.anonymous ? 'Anonymous' : authorName,
    type: post.type,
    domain: post.domain,
    body: post.body,
    anonymous: post.anonymous,
    status: post.status,
    replies: repliesByPost.get(post.id) ?? [],
    reactions: reactionsByPost.get(post.id) ?? [],
    createdAt: post.createdAt.toISOString(),
  }));

  return NextResponse.json({ data: result });
});

export const POST = withAuth(async (req, { userId }) => {
  const body = await req.json().catch(() => null);
  const parsed = CreatePostSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.message }, { status: 400 });
  }

  const { type, domain, body: postBody, anonymous } = parsed.data;

  const created = await db.transaction(async (tx) => {
    const [post] = await tx
      .insert(posts)
      .values({
        userId,
        type,
        domain: (domain as LifeDomain | undefined) ?? null,
        body: postBody.trim(),
        anonymous: anonymous ?? false,
      })
      .returning();

    const summary =
      type === 'BOOST_REQUEST'
        ? `Someone asked for a boost${domain ? ` in ${domain}` : ''}`
        : `Someone shared progress${domain ? ` in ${domain}` : ''}`;

    await tx.insert(activitySignals).values({
      userId,
      domain: (domain as LifeDomain | undefined) ?? null,
      type: 'post',
      summary,
    });

    const [user] = await tx
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    return {
      ...post,
      authorName: post.anonymous ? 'Anonymous' : (user?.name ?? 'Member'),
      replies: [],
      reactions: [],
      createdAt: post.createdAt.toISOString(),
    };
  });

  return NextResponse.json({ data: created }, { status: 201 });
});
