// Receptor público da Twilio: mensagens recebidas do WhatsApp e status de entrega das enviadas.
// Não guarda credencial da Twilio: repassa endereço, assinatura e parâmetros a twilio.receive_webhook, que confere a
// assinatura com o Auth Token do Vault e grava tudo numa transação. Conecta como edict_webhook, que só executa essa função.
import postgres from 'npm:postgres@3.4.7';

const database = postgres(Deno.env.get('EDICT_WEBHOOK_DATABASE_URL')!, { prepare: false, max: 1, idle_timeout: 20 });
const publicUrl = Deno.env.get('SUPABASE_URL')!.replace(/\/$/, '') + '/functions/v1/twilio-webhook';
const empty = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';
const answer = (status: number, body = '') =>
  new Response(status === 200 ? empty : body, { status, headers: { 'content-type': status === 200 ? 'text/xml' : 'text/plain' } });

Deno.serve(async (request) => {
  if (request.method !== 'POST') return answer(405);
  const signature = request.headers.get('x-twilio-signature');
  if (!signature) return answer(403);
  if (!(request.headers.get('content-type') ?? '').startsWith('application/x-www-form-urlencoded')) return answer(415);
  const text = await request.text();
  if (text.length > 64_000) return answer(413);
  const pairs = [...new URLSearchParams(text).entries()];
  // A Twilio assina o endereço exato que chamou: o público da função, com a mesma query (o id da mensagem no status).
  const url = publicUrl + new URL(request.url).search;
  try {
    const [row] = await database`SELECT twilio.receive_webhook(${url}, ${signature}, ${database.json(pairs)}) AS result`;
    const result = row?.result as string;
    if (result === 'invalid_signature') return answer(403);
    if (result === 'invalid_request') return answer(400);
    if (result === 'not_configured') return answer(503);
    return answer(200);
  } catch {
    // Sem detalhe na resposta; a Twilio registra a falha no próprio console e a função registra em failures quando chega ao banco.
    console.error(JSON.stringify({ event: 'twilio_webhook.failed' }));
    return answer(500);
  }
});
