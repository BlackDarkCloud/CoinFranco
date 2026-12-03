import 'server-only';

/**
 * Best-effort e-mail through Resend (https://resend.com). If RESEND_API_KEY is not set the call does
 * nothing: every message also exists as an in-app notification, so nothing depends on e-mail delivery.
 */
export async function sendEmail(to: string | undefined, subject: string, text: string): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  if (!key || !to) return;
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM ?? 'LCFG <onboarding@resend.dev>',
        to: [to],
        subject,
        text
      })
    });
  } catch (e) {
    console.error('[lcfg] email failed', e);
  }
}

export const notifyAdmins = (subject: string, text: string) => sendEmail(process.env.ADMIN_NOTIFY_EMAIL, subject, text);
