import nodemailer from 'nodemailer';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export type EmailDeliveryResult =
  | { ok: true; deliveryMode: 'email' }
  | { ok: true; deliveryMode: 'preview'; previewVerifyUrl: string }
  | { ok: false; error: string };

export function hasConfiguredEmailProvider(): boolean {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  return Boolean(resendKey || (smtpHost && smtpUser && smtpPass));
}

function buildVerificationEmailHtml(params: {
  recipientName: string;
  verifyUrl: string;
  isEmailChange?: boolean;
}): { subject: string; html: string; text: string } {
  const safeName = escapeHtml(params.recipientName || 'Student');
  const safeUrl = escapeHtml(params.verifyUrl);

  const subject = params.isEmailChange
    ? 'Confirm your new email address — A-Level Study Hub'
    : 'Confirm your email address — A-Level Study Hub';

  const heading = params.isEmailChange
    ? 'Confirm your new email address'
    : 'Verify your study account email';

  const bodyLine = params.isEmailChange
    ? 'Click the button below to finish updating the email address on your A-Level Study Hub account.'
    : 'Click the button below to verify your email address and unlock your A-Level Study Hub workspace.';

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background-color:#0D1015;color:#F5F5F4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#14171D;border:1px solid #292524;border-radius:12px;overflow:hidden;">
      <tr>
        <td style="padding:28px 32px;border-bottom:1px solid #292524;">
          <p style="margin:0;font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#A8A29E;">Cambridge AS &amp; A-Level Desk</p>
          <h1 style="margin:8px 0 0;font-size:22px;line-height:1.3;color:#FAFAF9;">${heading}</h1>
        </td>
      </tr>
      <tr>
        <td style="padding:28px 32px;">
          <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#E7E5E4;">Hi ${safeName},</p>
          <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#D6D3D1;">${bodyLine}</p>
          <table role="presentation" cellspacing="0" cellpadding="0">
            <tr>
              <td style="border-radius:8px;background-color:#10B981;">
                <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:700;color:#052E16;text-decoration:none;border-radius:8px;">
                  Confirm Email Address
                </a>
              </td>
            </tr>
          </table>
          <p style="margin:24px 0 6px;font-size:12px;color:#A8A29E;">Or paste this confirmation link in your browser (expires in 24 hours):</p>
          <p style="margin:0;font-size:12px;word-break:break-all;color:#34D399;">
            <a href="${safeUrl}" style="color:#34D399;">${safeUrl}</a>
          </p>
        </td>
      </tr>
      <tr>
        <td style="padding:18px 32px;background-color:#0D1015;border-top:1px solid #292524;font-size:12px;color:#78716C;">
          If you did not request this email, you can safely ignore it.
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = `${heading}\n\nHi ${params.recipientName || 'Student'},\n\n${bodyLine}\n\nConfirm here (expires in 24 hours): ${params.verifyUrl}\n`;

  return { subject, html, text };
}

export async function sendVerificationEmail(params: {
  to: string;
  recipientName: string;
  verifyUrl: string;
  isEmailChange?: boolean;
}): Promise<EmailDeliveryResult> {
  const { subject, html, text } = buildVerificationEmailHtml(params);

  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromAddress =
    process.env.EMAIL_FROM?.trim() ||
    process.env.SMTP_USER?.trim() ||
    'A-Level Study Hub <onboarding@resend.dev>';

  if (resendKey) {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [params.to],
          subject,
          html,
          text,
        }),
      });

      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { message?: string };
        return {
          ok: false,
          error: errBody.message || `Email service returned status ${response.status}.`,
        };
      }

      return { ok: true, deliveryMode: 'email' };
    } catch {
      return { ok: false, error: 'Failed to reach email provider (Resend).' };
    }
  }

  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const smtpPort = Number(process.env.SMTP_PORT || '587') || 587;

  if (smtpHost && smtpUser && smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      await transporter.sendMail({
        from: fromAddress,
        to: params.to,
        subject,
        html,
        text,
      });

      return { ok: true, deliveryMode: 'email' };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'SMTP delivery failed.';
      return { ok: false, error: `Could not send verification email: ${message}` };
    }
  }

  return {
    ok: true,
    deliveryMode: 'preview',
    previewVerifyUrl: params.verifyUrl,
  };
}
