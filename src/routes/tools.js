// Programas internos de Herramientas. Por ahora: Auditor SENADI.
const express = require('express');
const { callOpenAI, checkRateLimit } = require('./ai');
const store = require('../tools/senadi/store');
const prompts = require('../tools/senadi/prompts');
const claude = require('../tools/senadi/claude');

const router = express.Router();

const MAX_TEXT = 200_000;
const MAX_LOGO_BASE64 = 8 * 1024 * 1024;
const MAX_PDF_BASE64 = 7 * 1024 * 1024;
const PDFS = ['formulario', 'descuento', 'nombramiento'];
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

function extraerJSON(texto) {
  let t = String(texto).trim().replace(/^```json/i, '').replace(/^```/, '').replace(/```$/, '').trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start >= 0 && end > start) t = t.slice(start, end + 1);
  return JSON.parse(t);
}

function text(value) {
  return String(value ?? '').slice(0, MAX_TEXT).trim();
}

function rateLimit() {
  if (!checkRateLimit('tool:auditor-senadi')) {
    const err = new Error('Demasiadas consultas de IA. Espera un minuto.');
    err.status = 429;
    throw err;
  }
}

// json: la respuesta esperada es un objeto JSON (auditoría, observación) o texto libre (alcance).
// Respaldo con OpenAI: solo se usa si el servidor no tiene ANTHROPIC_API_KEY.
async function askAi(system, content, { maxTokens = 4000, json }) {
  rateLimit();
  const { text: answer } = await callOpenAI({
    messages: [
      { role: 'system', content: system },
      { role: 'user', content },
    ],
    maxTokens,
    json,
  });
  return answer;
}

function fail(res, err, fallback) {
  console.error('[tools/senadi]', err.message || err);
  res.status(err.status || 500).json({ error: err.message || fallback });
}

router.get('/senadi/observaciones', (_req, res) => {
  res.json({ observaciones: store.listObservations() });
});

// Pregunta a Claude Sonnet si la observación nueva ya está en la base. Si algo falla, no bloquea el guardado.
async function buscarParecida(extraida) {
  if (!claude.enabled()) return null;
  const base = store.listObservations();
  if (!base.length) return null;
  try {
    rateLimit();
    const resultado = await claude.ask({
      model: claude.MODELO_SIMILITUD,
      system: prompts.SIMILITUD_SYSTEM,
      content: prompts.similitudUser(base, extraida),
      schema: prompts.SIMILITUD_SCHEMA,
      effort: 'low',
      maxTokens: 4000,
    });
    if (!resultado.duplicada) return null;
    const observacion = base.find((o) => o.id === Number(resultado.id));
    return observacion ? { observacion, motivo: resultado.motivo } : null;
  } catch (err) {
    console.error('[tools/senadi] revisión de repetidas:', err.message || err);
    return null;
  }
}

// Registra una observación real: la IA extrae campo, patrón y regla, y se guarda para todos.
router.post('/senadi/observaciones', async (req, res) => {
  try {
    const textoOriginal = text(req.body?.texto);
    if (!textoOriginal) {
      return res.status(400).json({ error: 'Pega el texto de la observación o sube el PDF primero.' });
    }
    const forzar = req.body?.forzar === true;

    // Si la persona confirmó guardar una posible repetida, se reutiliza lo ya extraído.
    let extraida = forzar && req.body?.extraida && typeof req.body.extraida === 'object' ? req.body.extraida : null;
    if (!extraida) {
      if (claude.enabled()) {
        rateLimit();
        extraida = await claude.ask({
          system: prompts.OBSERVACION_SYSTEM,
          content: textoOriginal,
          schema: prompts.OBSERVACION_SCHEMA,
          maxTokens: 8000,
        });
      } else {
        const raw = await askAi(prompts.OBSERVACION_SYSTEM, textoOriginal, { maxTokens: 1500, json: true });
        extraida = extraerJSON(raw);
      }
    }

    if (!forzar) {
      const parecida = await buscarParecida(extraida);
      if (parecida) {
        return res.status(409).json({
          code: 'duplicate',
          error: 'Ya existe una observación parecida en la base.',
          parecida: parecida.observacion,
          motivo: parecida.motivo,
          extraida,
        });
      }
    }

    const observacion = store.addObservation({
      campo: extraida.campo,
      patron: extraida.patron,
      regla: extraida.regla,
      resumen: extraida.resumen,
      textoOriginal,
      registradoPor: req.body?.registradoPor,
    });
    res.status(201).json(observacion);
  } catch (err) {
    fail(res, err, 'No se pudo registrar la observación');
  }
});

// Sube a la base compartida las observaciones que alguien tenía solo en su navegador.
router.post('/senadi/observaciones/importar', (req, res) => {
  const items = Array.isArray(req.body?.observaciones) ? req.body.observaciones.slice(0, 500) : [];
  if (!items.length) {
    return res.status(400).json({ error: 'No hay observaciones para importar' });
  }
  const registradoPor = req.body?.registradoPor;
  res.json(store.importObservations(items.map((o) => ({ ...o, registradoPor: o.registradoPor || registradoPor }))));
});

router.delete('/senadi/observaciones/:id', (req, res) => {
  const deleted = store.deleteObservation(Number(req.params.id));
  if (!deleted) return res.status(404).json({ error: 'Observación no encontrada' });
  res.json({ ok: true, id: deleted.id });
});

// PDF completos (base64) para Claude. Se ignoran los que no parecen PDF o pesan demasiado:
// en ese caso se usa el texto extraído en el navegador.
function leerPdfs(input) {
  const pdfs = {};
  if (!input || typeof input !== 'object') return pdfs;
  for (const key of PDFS) {
    const data = typeof input[key] === 'string' ? input[key] : '';
    if (data && data.length <= MAX_PDF_BASE64 && data.startsWith('JVBER')) pdfs[key] = data;
  }
  return pdfs;
}

router.post('/senadi/auditar', async (req, res) => {
  try {
    const textoFormulario = text(req.body?.textoFormulario);
    if (!textoFormulario) {
      return res.status(400).json({ error: 'El formulario no tiene texto legible.' });
    }

    let logo = null;
    if (req.body?.logo?.data) {
      const mediaType = String(req.body.logo.mediaType || '').toLowerCase();
      if (!IMAGE_TYPES.has(mediaType)) {
        return res.status(400).json({ error: 'El logotipo debe ser PNG, JPG, WEBP o GIF.' });
      }
      if (String(req.body.logo.data).length > MAX_LOGO_BASE64) {
        return res.status(400).json({ error: 'El logotipo es demasiado pesado (máx. ~6 MB).' });
      }
      logo = { mediaType, data: String(req.body.logo.data) };
    }

    const textos = {
      textoFormulario,
      textoDescuento: text(req.body?.textoDescuento),
      textoNombramiento: text(req.body?.textoNombramiento),
    };
    const system = prompts.auditoriaSystem(store.listObservations());

    let json;
    if (claude.enabled()) {
      rateLimit();
      json = await claude.ask({
        system,
        content: prompts.auditoriaContentClaude({ ...textos, pdfs: leerPdfs(req.body?.pdfs), logo }),
        schema: prompts.AUDITORIA_SCHEMA,
        effort: 'high',
      });
    } else {
      const raw = await askAi(system, prompts.auditoriaContent({ ...textos, logo }), { maxTokens: 6000, json: true });
      json = extraerJSON(raw);
    }
    res.json(prompts.normalizarAuditoria(json));
  } catch (err) {
    fail(res, err, 'No se pudo completar la auditoría');
  }
});

router.post('/senadi/alcance', async (req, res) => {
  try {
    const observacion = text(req.body?.observacion);
    if (!observacion) {
      return res.status(400).json({ error: 'Pega el texto de la observación recibida.' });
    }
    const user = prompts.alcanceUser({
      tramite: text(req.body?.tramite),
      denominacion: text(req.body?.denominacion),
      observacion,
    });
    let borrador;
    if (claude.enabled()) {
      rateLimit();
      borrador = await claude.ask({ system: prompts.ALCANCE_SYSTEM, content: user, maxTokens: 16000 });
    } else {
      borrador = await askAi(prompts.ALCANCE_SYSTEM, user, { maxTokens: 2500, json: false });
    }
    res.json({ borrador: `${borrador.trim()}\n\n${prompts.ALCANCE_FIRMA}` });
  } catch (err) {
    fail(res, err, 'No se pudo generar el borrador');
  }
});

module.exports = router;
