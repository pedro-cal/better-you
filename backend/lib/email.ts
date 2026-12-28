/**
 * Email delivery helper.
 *
 * In development, logs the password reset token to the server console so the
 * flow can be tested without configuring an external email provider.
 * Replace the production branch with Resend / Postmark / SMTP when ready.
 */
export async function sendPasswordResetEmail(to: string, token: string): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    console.info(
      `[auth:password-reset] Password reset token for ${to}: ${token} (expires in 1 hour)`,
    );
    return;
  }

  console.warn(
    `[auth:password-reset] No email provider configured. Cannot deliver reset token to ${to}.`,
  );
}

