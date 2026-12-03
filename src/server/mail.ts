import { appUrl, getEnv, isProduction } from './env';

export type MailInput = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

export type MailResult = { sent: boolean };

/**
 * Envio transacional via Resend (HTTP, sem dependência). Sem chave configurada,
 * o conteúdo só aparece no console em desenvolvimento — nunca em produção,
 * porque o corpo contém o token de recuperação.
 */
export async function sendMail(input: MailInput): Promise<MailResult> {
  const env = getEnv();

  if (!env.RESEND_API_KEY) {
    if (!isProduction()) {
      console.info(
        `[mail:dev] para=${input.to} assunto="${input.subject}"\n${input.text}`,
      );
    }
    return { sent: false };
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.RESEND_API_KEY}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        from: env.MAIL_FROM,
        to: [input.to],
        subject: input.subject,
        text: input.text,
        html: input.html,
      }),
    });
    if (!response.ok) {
      // Status apenas; corpo pode conter e-mail do destinatário.
      console.error(`[mail] falha no envio (status ${response.status})`);
      return { sent: false };
    }
    return { sent: true };
  } catch {
    console.error('[mail] erro de rede no envio');
    return { sent: false };
  }
}

export function buildPinResetEmail(link: string): { subject: string; text: string; html: string } {
  const subject = 'Redefinir seu PIN — Desejo Aberto';
  const text = [
    'Recebemos um pedido para redefinir o PIN da sua conta no Desejo Aberto.',
    '',
    `Se foi você, abra este link (válido por 20 minutos): ${link}`,
    '',
    'Se não foi você, ignore esta mensagem. Nenhuma resposta é mostrada neste e-mail.',
  ].join('\n');

  const html = `<!doctype html>
<html lang="pt-BR"><body style="margin:0;background:#0b0a0e;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#f5f1f3">
  <table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#141118;border-radius:16px;padding:32px">
    <tr><td>
      <p style="margin:0 0 8px;font-size:12px;letter-spacing:.2em;text-transform:uppercase;color:#e0446b">Desejo Aberto</p>
      <h1 style="margin:0 0 16px;font-size:22px;font-weight:600">Redefinir seu PIN</h1>
      <p style="margin:0 0 24px;line-height:1.5;color:#c9c2c8">Recebemos um pedido para redefinir o PIN da sua conta. O link abaixo vale por 20 minutos e só pode ser usado uma vez.</p>
      <p style="margin:0 0 24px"><a href="${link}" style="display:inline-block;background:#e0446b;color:#fff;text-decoration:none;padding:14px 22px;border-radius:999px;font-weight:600">Criar novo PIN</a></p>
      <p style="margin:0;font-size:13px;line-height:1.5;color:#8f878e">Se não foi você, ignore esta mensagem. Nada sobre suas respostas é enviado por e-mail.</p>
      <p style="margin:24px 0 0;font-size:12px;color:#6f686e;word-break:break-all">${link}</p>
    </td></tr>
  </table>
</body></html>`;

  return { subject, text, html };
}

export function resetLinkFor(token: string): string {
  return `${appUrl()}/redefinir?token=${encodeURIComponent(token)}`;
}
