import { NextRequest, NextResponse } from 'next/server';
import { createHash, randomBytes } from 'crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { ForgotPasswordSchema } from '@better-you/shared';
import { db } from '@/src/db';
import { passwordResetTokens, users } from '@/src/db/schema';
import { sendPasswordResetEmail } from '@/lib/email';

const TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = ForgotPasswordSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.message }, { status: 400 });
  }

  const { email } = parsed.data;
  const message = 'If an account with that email exists, a reset token has been generated.';

  const [user] = await db.select({ id: users.id, email: users.email }).from(users).where(eq(users.email, email)).limit(1);

  if (!user) {
    return NextResponse.json({ data: { message } });
  }

  const rawToken = randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + TOKEN_TTL_MS);

  await db.transaction(async (tx) => {
    // Invalidate any previous unused tokens for this user
    await tx
      .update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(and(eq(passwordResetTokens.userId, user.id), isNull(passwordResetTokens.usedAt)));

    await tx.insert(passwordResetTokens).values({
      userId: user.id,
      tokenHash,
      expiresAt,
    });
  });

  await sendPasswordResetEmail(user.email, rawToken);

  return NextResponse.json({
    data: {
      message,
      ...(process.env.NODE_ENV !== 'production' ? { devToken: rawToken } : {}),
    },
  });
}

