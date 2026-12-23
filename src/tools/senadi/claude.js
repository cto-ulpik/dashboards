// Cliente de Claude para el Auditor SENADI. La clave vive solo en el servidor (.env).
// Si no hay ANTHROPIC_API_KEY, el auditor sigue funcionando con OpenAI como antes.
const { Anthropic } = require('@anthropic-ai/sdk');

const MODELO = process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';
const MODELO_SIMILITUD = process.env.ANTHROPIC_SIMILARITY_MODEL || 'claude-sonnet-5-5';

let client = null;

function enabled() {
  return Boolean(String(process.env.ANTHROPIC_API_KEY || '').trim());
}

function getClient() {
  if (!client) client = new Anthropic();
  return client;
}

function httpError(message, status = 502) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// Una llamada a Claude. Con `schema`, la respuesta es un objeto JSON que cumple ese esquema.
async function ask({ system, content, schema, model = MODELO, effort = 'medium', maxTokens = 32000 }) {
  const params = {
    model,
    max_tokens: maxTokens,
    // Si el modelo rechaza la petición por un filtro de seguridad, otro modelo la reintenta.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    // Reglas + base de observaciones: se cachea para que las siguientes consultas cuesten menos.
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content }],
    output_config: schema
      ? { effort, format: { type: 'json_schema', schema } }
      : { effort },
  };

  let message;
  try {
    message = await getClient().beta.messages.stream(params).finalMessage();
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      throw httpError('La clave de Claude (ANTHROPIC_API_KEY) no es válida. Revisa el .env del servidor.', 500);
    }
    if (err instanceof Anthropic.RateLimitError) {
      throw httpError('Claude está recibiendo demasiadas consultas. Espera un minuto e intenta de nuevo.', 429);
    }
    if (err instanceof Anthropic.BadRequestError) {
      throw httpError(`Claude no aceptó la consulta: ${err.message}`, 400);
    }
    if (err instanceof Anthropic.APIError) {
      throw httpError(`Error de Claude (${err.status ?? 'sin conexión'}): ${err.message}`);
    }
    throw err;
  }

  if (message.stop_reason === 'refusal') {
    throw httpError('La IA no pudo procesar estos documentos. Revisa que los archivos sean los del trámite.', 422);
  }
  if (message.stop_reason === 'max_tokens') {
    throw httpError('La respuesta de la IA quedó incompleta. Intenta de nuevo.');
  }

  const text = message.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('')
    .trim();
  if (!text) throw httpError('La IA no devolvió respuesta. Intenta de nuevo.');
  return schema ? JSON.parse(text) : text;
}

module.exports = { enabled, ask, MODELO, MODELO_SIMILITUD };
