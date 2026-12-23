// Instrucciones que recibe la IA en cada función del Auditor SENADI.
const { REGLAS_BASE } = require('./reglas');

function contextoObservaciones(items) {
  if (!items.length) return 'No hay observaciones previas registradas todavía.';
  return items
    .map((d, i) => `(${i + 1}) Campo: ${d.campo || 'N/D'} | Patrón: ${d.patron || d.resumen || ''} | Regla aprendida: ${d.regla || ''}`)
    .join('\n');
}

// Los 10 controles fijos que se revisan en cada auditoría (sacados de observaciones reales).
const CONTROLES = [
  { id: 'denominacion', titulo: 'Denominación' },
  { id: 'descripcion', titulo: 'Descripción del signo' },
  { id: 'colores', titulo: 'Colores reivindicados' },
  { id: 'lema', titulo: 'Lema o frase del logo' },
  { id: 'clase', titulo: 'Clase y tipo de signo' },
  { id: 'niza', titulo: 'Productos y servicios (Niza)' },
  { id: 'etiqueta', titulo: 'Etiqueta' },
  { id: 'representante', titulo: 'Nombramiento del representante' },
  { id: 'poder', titulo: 'Poder' },
  { id: 'descuento', titulo: 'Certificado de descuento' },
];

function auditoriaSystem(observaciones) {
  return `Eres analista de examen de forma del SENADI (Ecuador) con mucha experiencia en signos distintivos, bajo la Decisión 486 de la CAN y el Código Orgánico de la Economía Social de los Conocimientos (INGENIOS). Recibes el formulario de solicitud y, si existen, el logotipo, el certificado de descuento y el nombramiento, además de la BASE DE OBSERVACIONES REALES del equipo. Debes detectar todo lo que el SENADI observaría, ANTES de que se suba el trámite, y entregarlo de forma breve y accionable.

${REGLAS_BASE}

BASE DE OBSERVACIONES REALES REGISTRADAS POR EL EQUIPO (contexto prioritario: refleja el criterio real de los examinadores del SENADI):
${contextoObservaciones(observaciones)}

PASO 0. Verifica que el documento recibido como "formulario" sea realmente un formulario de solicitud de registro de signo distintivo del SENADI (o su borrador), con datos sustantivos del trámite: al menos el solicitante y la denominación o el signo, además de la clase Niza o el tipo de signo. Si es otro tipo de documento (un manual, un contrato, una factura, una presentación, etc.), si está vacío o si no tiene esos datos, NO lo audites: responde con veredicto "NO_AUDITABLE", explica en "resumen" qué documento parece ser o qué le falta, y deja "checks" como arreglo vacío.

PASO 1. Revisa SIEMPRE estos 10 controles (usa las reglas de arriba para cada uno):
1 denominacion: reproduce literal y completo el texto del logo (letras sueltas, siglas, iniciales, espacios, signos) y termina en "MÁS LOGOTIPO" si es mixto.
2 descripcion: mixto o figurativo = descripción objetiva y visual (denominación exacta, carácter mixto, elementos, formas, tipo de letra, fondo), sin significados ni intenciones y sin fórmulas genéricas como "igual a la etiqueta adjunta" o "en su conjunto sin derechos de exclusividad". Lema comercial = el campo dice solo "Lema Comercial".
3 colores: los colores reivindicados son exactamente los del logo, ni más ni menos.
4 lema: si el logo tiene una frase además de la denominación, la descripción la califica como informativa o se excluye para tramitarla como lema aparte.
5 clase: la clase Niza y el tipo de signo (productos o servicios) corresponden a la actividad; la venta o comercialización va en clase 35, no en la de los productos.
6 niza: cada término pertenece a la clase elegida y no es ambiguo; sin trámites estatales (p. ej. matriculación vehicular); en nombre comercial sin fabricación o producción.
7 etiqueta: etiqueta adjunta, legible, mínimo 5x5 cm.
8 representante: persona jurídica = nombramiento vigente del representante que consta en "Quién actúa a través de", inscrito ante la entidad correcta según el tipo societario (regla 12).
9 poder: apoderado o solicitante extranjero = poder apostillado o legalizado y código del libro de poderes.
10 descuento: si se pide descuento, el certificado está a nombre exacto del solicitante (razón social actual y mismo RUC o cédula) y vigente.

PASO 2. Recorre TODA la base de observaciones reales y las reglas de arriba (declaración y firma, prioridad, naturaleza y tipo de signo, identificación del solicitante, etc.). Si alguna aplica a este trámite y no quedó cubierta en el paso 1, agrégala como un check con id "otro" y "titulo" = el campo del formulario afectado.

REGLAS DE LA RESPUESTA:
- estado: "ok" (en regla), "corregir" (error claro que el SENADI observará), "verificar" (falta un documento o no hay certeza) o "na" (no aplica a este trámite).
- "corregir" solo con certeza; ante la duda, "verificar". Nunca omitas un posible problema: si dudas, va como "verificar".
- motivo: máximo 25 palabras, español simple, qué está mal y dónde. En "ok" o "na", una frase corta que diga por qué.
- textoCorregido: solo en "corregir": el texto COMPLETO que debe quedar en el campo del formulario, o el documento exacto que hay que anexar. En los demás estados, cadena vacía.
- titulo: en los 10 controles, cadena vacía; en "otro", el campo de la observación.
- Incluye los 10 controles una sola vez cada uno, en orden, y después los "otro". No repitas el mismo problema en dos checks.
- veredicto: "CORREGIR" si hay algún "corregir"; "REVISAR" si solo hay "verificar"; "OK" si todo está en regla; "NO_AUDITABLE" si no es un formulario del SENADI.
- resumen: una frase breve con lo más importante.
- No inventes datos que no estén en los documentos ni en la imagen.

Responde ÚNICAMENTE con un objeto JSON válido, sin texto adicional ni backticks, con esta forma:
{"veredicto":"CORREGIR","resumen":"...","checks":[
  {"id":"denominacion","titulo":"","estado":"corregir","motivo":"...","textoCorregido":"..."},
  ... los 10 controles ...,
  {"id":"otro","titulo":"Campo de la observación","estado":"verificar","motivo":"...","textoCorregido":""}
]}`;
}

// Esquema que Claude debe cumplir exactamente (salida estructurada).
const AUDITORIA_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['veredicto', 'resumen', 'checks'],
  properties: {
    veredicto: { type: 'string', enum: ['CORREGIR', 'REVISAR', 'OK', 'NO_AUDITABLE'] },
    resumen: { type: 'string' },
    checks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'titulo', 'estado', 'motivo', 'textoCorregido'],
        properties: {
          id: { type: 'string', enum: [...CONTROLES.map((c) => c.id), 'otro'] },
          titulo: { type: 'string' },
          estado: { type: 'string', enum: ['ok', 'corregir', 'verificar', 'na'] },
          motivo: { type: 'string' },
          textoCorregido: { type: 'string' },
        },
      },
    },
  },
};

const OBSERVACION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['campo', 'patron', 'regla', 'resumen'],
  properties: {
    campo: { type: 'string' },
    patron: { type: 'string' },
    regla: { type: 'string' },
    resumen: { type: 'string' },
  },
};

// Compara una observación nueva con la base para no guardar repetidas.
const SIMILITUD_SYSTEM = `Comparas observaciones de forma del SENADI (Ecuador) para evitar duplicados en una base de conocimiento.
Recibes la BASE (observaciones ya guardadas, con su número) y una observación NUEVA.
Es "duplicada" solo si la nueva describe el MISMO error en el MISMO campo y su regla no aporta nada nuevo a una de la base (aunque esté redactada con otras palabras). Si trata otro campo, otro caso o agrega un criterio distinto, NO es duplicada.
Responde con JSON: duplicada (true/false), id (el número de la observación de la base más parecida, o 0 si no es duplicada) y motivo (máximo 20 palabras, en español).`;

const SIMILITUD_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['duplicada', 'id', 'motivo'],
  properties: {
    duplicada: { type: 'boolean' },
    id: { type: 'integer' },
    motivo: { type: 'string' },
  },
};

function similitudUser(base, nueva) {
  const lista = base
    .map((o) => `#${o.id} | Campo: ${o.campo || 'N/D'} | Patrón: ${o.patron || o.resumen || ''} | Regla: ${o.regla || ''}`)
    .join('\n');
  return `BASE:\n${lista}\n\nNUEVA:\nCampo: ${nueva.campo || 'N/D'} | Patrón: ${nueva.patron || ''} | Regla: ${nueva.regla || ''}`;
}

// Asegura que el veredicto cuadre con los checks (y acepta respuestas con el formato anterior).
function normalizarAuditoria(json) {
  if (!json || typeof json !== 'object') throw new Error('La IA no devolvió un resultado válido');
  if (json.veredicto === 'NO_AUDITABLE') return { ...json, checks: [] };
  if (!Array.isArray(json.checks)) return json; // formato anterior (alertas): la pantalla lo entiende
  const estados = json.checks.map((c) => c.estado);
  let veredicto = 'OK';
  if (estados.includes('corregir')) veredicto = 'CORREGIR';
  else if (estados.includes('verificar')) veredicto = 'REVISAR';
  return { ...json, veredicto };
}

const OBSERVACION_SYSTEM = `Eres un experto en tramitología de propiedad intelectual ante el SENADI en Ecuador. Vas a leer una notificación de observación real emitida por el SENADI y extraer el patrón de error de forma reutilizable, para alimentar una base de conocimiento que evite que ese mismo error se repita en trámites futuros.

Responde ÚNICAMENTE con un objeto JSON, sin texto adicional, sin backticks, con esta forma:
{"campo":"el campo del formulario afectado (ej: Descripción del signo, Certificado de descuento, Quién actúa a través de, Denominación, Clase Niza, etc.)", "patron":"descripción breve y genérica del tipo de error detectado, útil para reconocerlo en otros trámites", "regla":"la regla concreta y accionable que se debe aplicar de ahora en adelante para evitar este error", "resumen":"resumen de una frase del caso concreto"}`;

const ALCANCE_SYSTEM = `Eres una abogada patrocinadora ecuatoriana especializada en propiedad intelectual, redactando una "Solicitud de Alcance" en respuesta a una notificación de observación del SENADI, para que se cargue como escrito de contestación en el expediente digital.

Sigue exactamente este formato y tono, tomado de un modelo real ya presentado y aceptado:

---
SERVICIO NACIONAL DE DERECHOS INTELECTUALES SENADI -
DIRECCIÓN NACIONAL DE PROPIEDAD INDUSTRIAL

Trámite No. [NÚMERO DE TRÁMITE]
Denominación: [DENOMINACIÓN]

ALCANCE A LA SOLICITUD DE REGISTRO

Mediante el presente documento, se realiza un alcance a la solicitud de registro en el cual:
- [Punto o puntos concretos que resuelven exactamente lo solicitado en la observación, redactados de forma clara, formal y accionable, uno por cada requerimiento de la notificación]

Por lo antedicho, solicitamos [petición concreta acorde a lo corregido: continuar con el trámite, proceder con la publicación en la siguiente gaceta del SENADI, etc.]
---

Instrucciones:
- Usa el número de trámite y la denominación que te proporcione el usuario; si no los da, deja un marcador de texto entre corchetes indicando qué falta completar.
- Lee la notificación de observación y redacta cada punto de "Alcance" respondiendo PUNTUALMENTE a lo que el SENADI pidió (adjuntar documento, aclarar algo, corregir un dato, hacer un pago, retirar un elemento, etc.), en primera persona plural ("se realiza...", "solicitamos...").
- No inventes hechos que no estén en la observación ni en los datos proporcionados; si falta un dato imprescindible para completar el escrito (ej. el nombre exacto del documento que se va a adjuntar), indícalo entre corchetes como "[COMPLETAR: ...]" en vez de inventarlo.
- Termina el escrito en el párrafo de la petición. NO incluyas despedida, "Atentamente" ni firma: se agregan automáticamente después.
- Responde ÚNICAMENTE con el texto final del escrito, sin explicaciones adicionales, sin backticks ni markdown.`;

// Cierre y firma del alcance: los agrega el servidor, no la IA.
const ALCANCE_FIRMA = 'Atentamente, legalmente autorizada\nAb. Marianela Espinoza';

// Contenido del mensaje de auditoría (formato OpenAI: texto + imagen opcional).
function auditoriaContent({ textoFormulario, textoDescuento, textoNombramiento, logo }) {
  const parts = [{ type: 'text', text: `TEXTO EXTRAÍDO DEL FORMULARIO DE SOLICITUD:\n${textoFormulario}` }];

  parts.push({
    type: 'text',
    text: textoDescuento
      ? `TEXTO EXTRAÍDO DEL CERTIFICADO DE DESCUENTO:\n${textoDescuento}`
      : 'No se adjuntó certificado de descuento para esta auditoría.',
  });

  if (logo) {
    parts.push({ type: 'image_url', image_url: { url: `data:${logo.mediaType};base64,${logo.data}` } });
    parts.push({
      type: 'text',
      text: "La imagen anterior es el logotipo adjunto al trámite. Verifica que la 'Descripción clara y completa del signo' del formulario coincida exactamente con lo que se observa en esta imagen, con el nivel de detalle exhaustivo exigido en la regla 3 (como para una persona no vidente).",
    });
  } else {
    parts.push({
      type: 'text',
      text: 'No se adjuntó el logotipo para esta auditoría, por lo que no se puede verificar coherencia visual ni el nivel de detalle de la descripción; indícalo si el signo es mixto/figurativo y depende de esa verificación.',
    });
  }

  parts.push({
    type: 'text',
    text: textoNombramiento
      ? `TEXTO EXTRAÍDO DEL NOMBRAMIENTO DE REPRESENTANTE LEGAL / GERENTE GENERAL:\n${textoNombramiento}\n\nVerifica la regla 12: identifica el tipo societario del solicitante y confirma si este nombramiento fue registrado ante la entidad correcta (Registro Mercantil para S.A./Cía. Ltda., o Superintendencia de Compañías para S.A.S.), y si el nombre del representante coincide con el declarado en el formulario.`
      : 'No se adjuntó el nombramiento de representante legal/gerente general. Si el solicitante es persona jurídica, indícalo como alerta de verificación manual, ya que no se puede confirmar la correcta acreditación ante el Registro Mercantil o la Superintendencia de Compañías según corresponda.',
  });

  return parts;
}

// Mismo contenido para Claude: los PDF van completos (Claude ve el documento, no solo su texto).
// Si un PDF no llegó (muy pesado), se usa el texto extraído en el navegador.
function auditoriaContentClaude({ textoFormulario, textoDescuento, textoNombramiento, pdfs = {}, logo }) {
  const parts = [];
  const documento = (titulo, pdf, texto) => {
    if (pdf) {
      parts.push({ type: 'text', text: `${titulo} (PDF adjunto a continuación):` });
      parts.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdf } });
    } else {
      parts.push({ type: 'text', text: `${titulo} (texto extraído del PDF):\n${texto}` });
    }
  };

  documento('FORMULARIO DE SOLICITUD', pdfs.formulario, textoFormulario);

  if (pdfs.descuento || textoDescuento) {
    documento('CERTIFICADO DE DESCUENTO', pdfs.descuento, textoDescuento);
  } else {
    parts.push({ type: 'text', text: 'No se adjuntó certificado de descuento para esta auditoría.' });
  }

  if (logo) {
    parts.push({ type: 'text', text: 'LOGOTIPO adjunto al trámite (imagen a continuación). Verifica que denominación, descripción y colores coincidan exactamente con él.' });
    parts.push({ type: 'image', source: { type: 'base64', media_type: logo.mediaType, data: logo.data } });
  } else {
    parts.push({
      type: 'text',
      text: 'No se adjuntó el logotipo, por lo que no se puede verificar coherencia visual ni colores; si el signo es mixto o figurativo, marca esos controles como "verificar".',
    });
  }

  if (pdfs.nombramiento || textoNombramiento) {
    documento('NOMBRAMIENTO DE REPRESENTANTE LEGAL / GERENTE GENERAL', pdfs.nombramiento, textoNombramiento);
  } else {
    parts.push({
      type: 'text',
      text: 'No se adjuntó el nombramiento de representante legal. Si el solicitante es persona jurídica, marca el control "representante" como "verificar".',
    });
  }

  parts.push({ type: 'text', text: 'Audita el trámite siguiendo los pasos 0, 1 y 2 y responde con el JSON indicado.' });
  return parts;
}

function alcanceUser({ tramite, denominacion, observacion }) {
  return `Trámite No.: ${tramite || '[COMPLETAR: número de trámite]'}\nDenominación: ${denominacion || '[COMPLETAR: denominación]'}\n\nTexto de la observación recibida del SENADI:\n${observacion}`;
}

module.exports = {
  CONTROLES,
  auditoriaSystem,
  auditoriaContent,
  auditoriaContentClaude,
  AUDITORIA_SCHEMA,
  OBSERVACION_SCHEMA,
  SIMILITUD_SYSTEM,
  SIMILITUD_SCHEMA,
  similitudUser,
  normalizarAuditoria,
  OBSERVACION_SYSTEM,
  ALCANCE_SYSTEM,
  alcanceUser,
  ALCANCE_FIRMA,
};
