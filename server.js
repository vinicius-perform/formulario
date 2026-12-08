import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const PORT = Number(process.env.PORT) || 3050;
const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const ROOT_DIR = process.cwd();
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const SEED_CONFIG_FILE = path.join(ROOT_DIR, 'data', 'config.json');
const DATA_DIR = IS_SERVERLESS ? path.join(os.tmpdir(), 'sala-secreta-data') : path.join(ROOT_DIR, 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const LEADS_FILE = path.join(DATA_DIR, 'leads.json');
const STATS_FILE = path.join(DATA_DIR, 'stats.json');

const LOW_REVENUE_RE = /^(menos de|abaixo de|até) r\$|35 mil a 49|21 mil a/i;
const EXCLUDED_SEGMENT_RE = /seguros|cons[oó]rcio|im[oó]veis/i;

// Credenciais do painel /admin armazenadas apenas como hashes (nunca em texto puro no código)
const ADMIN_COOKIE_NAME = 'fa_admin_session';
const ADMIN_SESSION_TTL_SEC = 60 * 60 * 12; // 12 horas
const ADMIN_SALT = 'fa_ss_2026_v1';
const DEFAULT_ADMIN_USER_HASH =
  '13061cf54f47ccdd9128b90ce037f3f7a4dcf0d22f26f7195647f5ddc3483aeb';
const DEFAULT_ADMIN_PASS_HASH =
  '55d830665fb943d0423157928beccdddda19754050a3b1a2b5129bbf4cde0c48b3d0f6a329bab80b828a80978d20ce735822b7bd9c7ae83d3b6410197cfd89dd';
const AUTH_SIGNING_SECRET =
  process.env.ADMIN_AUTH_SECRET ||
  crypto
    .createHash('sha256')
    .update(`${DEFAULT_ADMIN_PASS_HASH}:${ADMIN_SALT}:session`)
    .digest('hex');

function timingSafeHexEqual(aHex, bHex) {
  const a = Buffer.from(String(aHex || ''), 'utf8');
  const b = Buffer.from(String(bHex || ''), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function verifyAdminCredentials(username, password) {
  const userClean = String(username || '').trim();
  const passRaw = String(password || '');
  if (!userClean || !passRaw) return false;

  if (process.env.ADMIN_USER && process.env.ADMIN_PASS) {
    const uOk = timingSafeHexEqual(
      crypto.createHash('sha256').update(userClean).digest('hex'),
      crypto.createHash('sha256').update(process.env.ADMIN_USER.trim()).digest('hex')
    );
    const pOk = timingSafeHexEqual(
      crypto.createHash('sha256').update(passRaw).digest('hex'),
      crypto.createHash('sha256').update(process.env.ADMIN_PASS).digest('hex')
    );
    return uOk && pOk;
  }

  const userHash = crypto.createHash('sha256').update(userClean).digest('hex');
  const passHash = crypto.scryptSync(passRaw, ADMIN_SALT, 64).toString('hex');
  return (
    timingSafeHexEqual(userHash, DEFAULT_ADMIN_USER_HASH) &&
    timingSafeHexEqual(passHash, DEFAULT_ADMIN_PASS_HASH)
  );
}

function parseCookies(req) {
  const header = String(req.headers?.cookie || '');
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function createSessionToken(username) {
  const payload = Buffer.from(
    JSON.stringify({
      u: username,
      exp: Math.floor(Date.now() / 1000) + ADMIN_SESSION_TTL_SEC,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', AUTH_SIGNING_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionFromRequest(req) {
  const cookies = parseCookies(req);
  const token = cookies[ADMIN_COOKIE_NAME];
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', AUTH_SIGNING_SECRET)
    .update(payload)
    .digest('base64url');
  if (!timingSafeHexEqual(sig, expectedSig)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.exp || data.exp < Math.floor(Date.now() / 1000)) return null;
    return data;
  } catch {
    return null;
  }
}

function buildSessionCookie(req, value, maxAgeSec) {
  const proto = String(req.headers?.['x-forwarded-proto'] || '');
  const isHttps = IS_SERVERLESS || proto.includes('https');
  const attrs = [
    `${ADMIN_COOKIE_NAME}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttps) attrs.push('Secure');
  return attrs.join('; ');
}

const DEFAULT_CONFIG = {
  settings: {
    offerName: 'Sala Secreta',
    brandName: 'Fazendo Acontecer · Sala Secreta',
    title: 'Me dê 10 dias e eu coloco um SDR treinado na sua operação',
    subtitle:
      'Se ele não performar, você não paga. Para mentorias High Ticket, consultorias e serviços online que faturam a partir de R$ 50 mil por mês.',
    startButton: 'Quero entrar na Sala Secreta',
    introMeta: 'Leva menos de 1 minuto',
    nextButton: 'Continuar',
    backButton: 'Voltar',
    finishButton: 'Falar no WhatsApp',
    progressLabel: '',
    redirectTitle: 'Tudo certo! Vamos confirmar a sua vaga na Sala Secreta.',
    redirectText:
      'Em instantes vamos abrir o WhatsApp com a sua mensagem pronta. É só tocar em enviar.',
    retryButton: 'Abrir o WhatsApp agora',
    noWhatsappText:
      'Recebemos suas respostas. Em breve entraremos em contato para confirmar a sua vaga na Sala Secreta.',
    privacyTitle: 'Aviso de privacidade',
    privacyText:
      'Os dados informados neste questionário (nome, telefone e respostas) serão usados apenas para entrarmos em contato com você a respeito de "Sala Secreta".\n\nNão vendemos nem compartilhamos seus dados com terceiros para fins comerciais. Eles ficam armazenados com segurança e são acessados apenas pela nossa equipe.\n\nVocê pode pedir a correção ou a exclusão dos seus dados a qualquer momento, respondendo à nossa conversa no WhatsApp.\n\n[Edite este texto no painel: inclua o nome e o CNPJ da sua empresa e um e-mail de contato para assuntos de privacidade.]',
    colorBg: '#070b08',
    colorText: '#f5f3ee',
    colorAccent: '#d4a136',
    heroImage: '/assets/hero.jpg',
    heroImageAlt: 'Equipe da Fazendo Acontecer que conduz a Sala Secreta',
    layout: 'quiz',
    pageSlug: 'sala-secreta',
    pageName: 'Sala Secreta — VSL SDR em 10 dias',
    // Configurações operacionais editáveis em /admin
    whatsappNumber: '558894425308',
    whatsappMessageTemplate:
      'Olá! Meu nome é {nome} e acabei de preencher o formulário da Sala Secreta.\n\n• Segmento: {segmento}\n• Faturamento mensal: {faturamento}\n• Vendas por videochamada: {fechamento}\n• Tráfego pago: {trafego}\n• Sócios: {socios}',
    autoRedirectWhatsApp: true,
    redirectSeconds: 5,
    pixelId: '1049112404466926',
    metaAccessToken: '',
    tiktokPixelId: '',
    clarityId: '',
    webhookUrl: '',
    googleSheetsWebhookUrl:
      'https://script.google.com/macros/s/AKfycbzUcrLJu52w7rfxH4brNDFi7WLkKYvzBwp0Mv7LEZ9WHBmloz_IFfVSZjfznedWg7eJbQ/exec',
    syncPartialLeadsToSheets: true,
  },
  questions: [
    {
      id: 73,
      key: 'phone',
      type: 'phone',
      label: 'Qual é o seu WhatsApp?',
      help: 'Vamos usar este número apenas para falar com você sobre a Sala Secreta.',
      placeholder: '(11) 99999-9999',
      required: true,
      options: [],
    },
    {
      id: 74,
      key: 'segment',
      type: 'single',
      label: 'O que a sua empresa vende pela internet?',
      help: '',
      placeholder: '',
      required: true,
      options: [
        'Mentoria, consultoria ou treinamento',
        'Curso ou infoproduto',
        'Serviço profissional (advocacia, arquitetura, contabilidade, BPO, engenharia)',
        'SaaS ou solução digital',
        'Outro serviço especializado',
        'Produtos físicos ou saúde',
        'Corretagem de seguros, consórcios ou imóveis',
      ],
    },
    {
      id: 77,
      key: 'revenue',
      type: 'single',
      label: 'Qual é o faturamento mensal aproximado da empresa?',
      help: '',
      placeholder: '',
      required: true,
      options: [
        'Menos de R$ 35 mil',
        'De R$ 35 mil a 49 mil',
        'De R$ 50 mil a R$ 99 mil',
        'Acima de R$ 100 mil',
      ],
    },
    {
      id: 80,
      key: 'closing',
      type: 'single',
      label: 'Quem conduz e fecha as vendas por videochamada hoje?',
      help: '',
      placeholder: '',
      required: true,
      options: [
        'Eu (dono ou sócio) conduzo e fecho',
        'Divido com um vendedor, mas o fechamento passa por mim',
        'Um vendedor do time conduz e fecha sem mim',
        'Ainda não vendemos por videochamada',
      ],
    },
    {
      id: 81,
      key: 'traffic',
      type: 'single',
      label: 'A empresa investe em tráfego pago para gerar oportunidades?',
      help: '',
      placeholder: '',
      required: true,
      options: [
        'Sim, investimos todo mês',
        'Já investimos, mas está pausado',
        'Ainda não investimos',
      ],
    },
    {
      id: 82,
      key: 'partners',
      type: 'single',
      label: 'Se há outros sócios que decidem, todos participariam da videochamada?',
      help: 'Se a empresa tem sócios, todos precisam participar da videochamada. Sem todos os sócios, o diagnóstico não acontece.',
      placeholder: '',
      required: true,
      options: [
        'Não tenho sócios, eu decido',
        'Sim, todos os sócios participariam',
        'Nem todos os sócios poderiam participar',
      ],
    },
    {
      id: 83,
      key: 'name',
      type: 'name',
      label: 'Para finalizar, qual é o seu nome?',
      help: '',
      placeholder: 'Digite seu nome',
      required: true,
      options: [],
    },
  ],
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
};

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function applyEnvOverrides(config) {
  const settings = { ...config.settings };
  if (process.env.GOOGLE_SHEETS_WEBHOOK_URL) {
    settings.googleSheetsWebhookUrl = process.env.GOOGLE_SHEETS_WEBHOOK_URL.trim();
  }
  if (process.env.WEBHOOK_URL) {
    settings.webhookUrl = process.env.WEBHOOK_URL.trim();
  }
  if (process.env.WHATSAPP_NUMBER) {
    settings.whatsappNumber = process.env.WHATSAPP_NUMBER.trim();
  }
  if (process.env.META_PIXEL_ID) {
    settings.pixelId = process.env.META_PIXEL_ID.trim();
  }
  if (process.env.META_ACCESS_TOKEN) {
    settings.metaAccessToken = process.env.META_ACCESS_TOKEN.trim();
  }
  return { ...config, settings };
}

function readConfig() {
  ensureDataDir();
  if (!fs.existsSync(CONFIG_FILE)) {
    let seed = structuredClone(DEFAULT_CONFIG);
    if (SEED_CONFIG_FILE !== CONFIG_FILE && fs.existsSync(SEED_CONFIG_FILE)) {
      try {
        const parsedSeed = JSON.parse(fs.readFileSync(SEED_CONFIG_FILE, 'utf-8'));
        seed = {
          settings: { ...DEFAULT_CONFIG.settings, ...(parsedSeed.settings || {}) },
          questions:
            Array.isArray(parsedSeed.questions) && parsedSeed.questions.length > 0
              ? parsedSeed.questions
              : structuredClone(DEFAULT_CONFIG.questions),
        };
      } catch {
        // usa DEFAULT_CONFIG
      }
    }
    try {
      fs.writeFileSync(CONFIG_FILE, JSON.stringify(seed, null, 2), 'utf-8');
    } catch {
      // ignora se sistema de arquivos for somente leitura
    }
    return applyEnvOverrides(seed);
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
    return applyEnvOverrides({
      settings: { ...DEFAULT_CONFIG.settings, ...(parsed.settings || {}) },
      questions:
        Array.isArray(parsed.questions) && parsed.questions.length > 0
          ? parsed.questions
          : structuredClone(DEFAULT_CONFIG.questions),
    });
  } catch {
    return applyEnvOverrides(structuredClone(DEFAULT_CONFIG));
  }
}

function writeConfig(nextConfig) {
  ensureDataDir();
  const current = readConfig();
  const merged = {
    settings: {
      ...current.settings,
      ...(nextConfig.settings || {}),
    },
    questions:
      Array.isArray(nextConfig.questions) && nextConfig.questions.length > 0
        ? nextConfig.questions
        : current.questions,
  };
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(merged, null, 2), 'utf-8');
  return merged;
}

function readLeads() {
  ensureDataDir();
  if (!fs.existsSync(LEADS_FILE)) {
    fs.writeFileSync(LEADS_FILE, '[]', 'utf-8');
    return [];
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(LEADS_FILE, 'utf-8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLeads(leads) {
  ensureDataDir();
  fs.writeFileSync(LEADS_FILE, JSON.stringify(leads, null, 2), 'utf-8');
}

function readStats() {
  ensureDataDir();
  if (!fs.existsSync(STATS_FILE)) {
    const initial = { visits: 0 };
    fs.writeFileSync(STATS_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    return JSON.parse(fs.readFileSync(STATS_FILE, 'utf-8'));
  } catch {
    return { visits: 0 };
  }
}

function incrementVisits() {
  const stats = readStats();
  stats.visits = (Number(stats.visits) || 0) + 1;
  fs.writeFileSync(STATS_FILE, JSON.stringify(stats, null, 2), 'utf-8');
  return stats;
}

function sendJson(res, status, data, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      return Promise.resolve(req.body);
    }
    const text = Buffer.isBuffer(req.body) ? req.body.toString('utf-8') : String(req.body);
    if (!text) return Promise.resolve({});
    try {
      return Promise.resolve(JSON.parse(text));
    } catch {
      return Promise.reject(new Error('JSON inválido.'));
    }
  }
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error('Payload muito grande.'));
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('JSON inválido.'));
      }
    });
    req.on('error', reject);
  });
}

function extractAnswerByKey(questions, answers, key, fallbackRe) {
  const q =
    questions.find((item) => item.key === key) ||
    questions.find((item) => fallbackRe && fallbackRe.test(item.label || ''));
  if (!q) return '';
  const val = answers?.[q.id] ?? answers?.[String(q.id)] ?? '';
  return Array.isArray(val) ? val.join(', ') : String(val || '').trim();
}

function normalizeTracking(rawUtm) {
  const u = rawUtm && typeof rawUtm === 'object' ? rawUtm : {};
  const pick = (...keys) => {
    for (const k of keys) {
      const v = u[k];
      if (v != null && String(v).trim() !== '') return String(v).trim();
    }
    return '';
  };

  return {
    ...u,
    campaign_id: pick('campaign_id', 'meta_campanha', 'campanha', 'Campanha', 'utm_campaign'),
    adset_id: pick('adset_id', 'meta_conjunto', 'conjunto', 'Conjunto', 'utm_adset', 'utm_medium'),
    ad_id: pick('ad_id', 'meta_anuncio', 'anuncio', 'Anuncio', 'Anúncio', 'utm_ad', 'utm_content'),
    utm_source: pick('utm_source'),
    utm_medium: pick('utm_medium'),
    utm_campaign: pick('utm_campaign'),
    utm_content: pick('utm_content'),
    utm_term: pick('utm_term'),
    fbclid: pick('fbclid'),
    gclid: pick('gclid'),
    fbc: pick('fbc'),
    fbp: pick('fbp'),
  };
}

function classifyLeadType(revenue, isExcluded) {
  if (isExcluded) return 'D';
  const r = String(revenue || '').trim().toLowerCase();
  if (!r) return '';
  if (r.includes('acima de r$ 100') || r.includes('acima de 100') || r.includes('300 mil')) {
    return 'A';
  }
  if (r.includes('50 mil') && (r.includes('99') || r.includes('100'))) {
    return 'B';
  }
  if (r.includes('35 mil') && (r.includes('49') || r.includes('50'))) {
    return 'C';
  }
  if (r.includes('menos de r$ 35') || r.includes('abaixo de') || r.includes('21 mil')) {
    return 'D';
  }
  return 'D';
}

function evaluateLead(questions, answers) {
  const phone = extractAnswerByKey(questions, answers, 'phone', /whatsapp|telefone/i);
  const name = extractAnswerByKey(questions, answers, 'name', /seu nome/i);
  const segment = extractAnswerByKey(questions, answers, 'segment', /vende pela internet|empresa vende/i);
  const revenue = extractAnswerByKey(questions, answers, 'revenue', /faturamento mensal/i);
  const closing = extractAnswerByKey(questions, answers, 'closing', /videochamada hoje/i);
  const traffic = extractAnswerByKey(questions, answers, 'traffic', /tráfego pago/i);
  const partners = extractAnswerByKey(questions, answers, 'partners', /outros sócios/i);

  const isExcluded = EXCLUDED_SEGMENT_RE.test(segment);
  const leadType = classifyLeadType(revenue, isExcluded);
  const isQualified = !isExcluded && (leadType === 'A' || leadType === 'B');

  return {
    phone,
    name,
    segment,
    revenue,
    closing,
    traffic,
    partners,
    leadType,
    isExcluded,
    isQualified,
  };
}

function buildWhatsAppUrl(settings, summary) {
  const digits = String(settings.whatsappNumber || '').replace(/\D/g, '');
  if (!digits) return null;

  const template =
    settings.whatsappMessageTemplate ||
    'Olá! Meu nome é {nome} e acabei de responder o questionário da Sala Secreta.';

  const text = template
    .replace(/\{nome\}/gi, summary.name || 'Visitante')
    .replace(/\{whatsapp\}/gi, summary.phone || '')
    .replace(/\{segmento\}/gi, summary.segment || '')
    .replace(/\{faturamento\}/gi, summary.revenue || '')
    .replace(/\{fechamento\}/gi, summary.closing || '')
    .replace(/\{trafego\}/gi, summary.traffic || '')
    .replace(/\{socios\}/gi, summary.partners || '');

  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

async function dispatchWebhook(webhookUrl, eventName, leadRecord) {
  if (!webhookUrl || !webhookUrl.trim()) return;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    await fetch(webhookUrl.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: eventName, lead: leadRecord }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
  } catch (err) {
    console.warn('[Webhook] Erro ao notificar:', err?.message || err);
  }
}

async function sendToGoogleSheets(webhookUrl, eventName, leadRecord) {
  if (!webhookUrl || !webhookUrl.trim()) {
    return { ok: false, skipped: true, error: 'URL do Apps Script não configurada.' };
  }
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    const response = await fetch(webhookUrl.trim(), {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        event: eventName,
        lead: leadRecord,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    const rawText = await response.text();
    let parsed = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = { raw: rawText.slice(0, 240) };
    }
    const ok = response.ok && parsed && parsed.ok !== false;
    return {
      ok,
      status: response.status,
      data: parsed,
      error: ok ? null : parsed?.error || `HTTP ${response.status}`,
    };
  } catch (err) {
    console.warn('[GoogleSheets] Erro ao sincronizar:', err?.message || err);
    return { ok: false, error: err?.message || 'Falha de conexão com Google Apps Script.' };
  }
}

function recordSheetsSyncResult(leadId, result) {
  try {
    const leads = readLeads();
    const item = leads.find((l) => l.id === leadId);
    if (!item) return;
    item.sheetsSync = {
      ok: Boolean(result.ok),
      row: result.data?.row || item.sheetsSync?.row || null,
      operation: result.data?.operation || null,
      sheetName: result.data?.sheetName || 'Formulário',
      error: result.error || null,
      updatedAt: new Date().toISOString(),
    };
    writeLeads(leads);
  } catch (err) {
    console.warn('[GoogleSheets] Erro ao salvar status local:', err?.message || err);
  }
}

const LEAD_VALUES = { A: 600, B: 300, C: 100, D: 1 };

function sha256Normalized(value) {
  if (!value) return null;
  const clean = String(value).trim().toLowerCase();
  if (!clean) return null;
  return crypto.createHash('sha256').update(clean, 'utf8').digest('hex');
}

function hashPhoneBr(phone) {
  if (!phone) return null;
  let digits = String(phone).replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 10 || digits.length === 11) {
    digits = `55${digits}`;
  }
  return sha256Normalized(digits);
}

async function sendMetaCapiLeadEvents(settings, record, metaCtx, clientIp) {
  const pixelId = String(settings.pixelId || '').trim();
  const accessToken = String(settings.metaAccessToken || '').trim();
  if (!pixelId || !accessToken) return;

  const classe = ['A', 'B', 'C', 'D'].includes(record.leadType) ? record.leadType : 'D';
  const baseId = String(metaCtx?.externalId || record.token || record.id || '').trim();
  if (!baseId) return;

  const nowSec = Math.floor(Date.now() / 1000);
  const reqTime = Number(metaCtx?.eventTime);
  const eventTime =
    reqTime && reqTime <= nowSec + 60 && reqTime >= nowSec - 7 * 24 * 3600 ? reqTime : nowSec;

  const userData = {};
  const ph = hashPhoneBr(record.summary?.phone);
  if (ph) userData.ph = [ph];
  const fullName = String(record.summary?.name || '').trim();
  if (fullName) {
    const parts = fullName.split(/\s+/);
    const fn = sha256Normalized(parts[0]);
    if (fn) userData.fn = [fn];
    if (parts.length > 1) {
      const ln = sha256Normalized(parts.slice(1).join(' '));
      if (ln) userData.ln = [ln];
    }
  }
  const extHash = sha256Normalized(baseId);
  if (extHash) userData.external_id = [extHash];
  if (metaCtx?.fbc || record.utm?.fbc) userData.fbc = String(metaCtx?.fbc || record.utm?.fbc);
  if (metaCtx?.fbp || record.utm?.fbp) userData.fbp = String(metaCtx?.fbp || record.utm?.fbp);
  if (metaCtx?.userAgent) userData.client_user_agent = String(metaCtx.userAgent);
  if (clientIp) userData.client_ip_address = String(clientIp);

  const customData = {
    currency: 'BRL',
    value: LEAD_VALUES[classe] || 1,
    lead_class: classe,
    content_name: settings.offerName || 'Sala Secreta',
  };

  const makeEvent = (eventName, eventId) => {
    const ev = {
      event_name: eventName,
      event_time: eventTime,
      event_id: eventId,
      action_source: 'website',
      user_data: userData,
      custom_data: customData,
    };
    if (metaCtx?.eventSourceUrl) {
      ev.event_source_url = String(metaCtx.eventSourceUrl);
    }
    return ev;
  };

  const events = [
    makeEvent('Lead', baseId),
    makeEvent(`Lead ${classe}`, `${baseId}_${classe}`),
  ];

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(accessToken)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: events }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!resp.ok) {
      const errTxt = await resp.text().catch(() => '');
      console.warn(`[Meta CAPI] HTTP ${resp.status}: ${errTxt.slice(0, 200)}`);
    }
  } catch (err) {
    console.warn('[Meta CAPI] Falha ao enviar eventos:', err?.message || err);
  }
}

function sanitizePublicConfig(config) {
  const {
    webhookUrl,
    googleSheetsWebhookUrl,
    syncPartialLeadsToSheets,
    metaAccessToken,
    whatsappNumber,
    whatsappMessageTemplate,
    ...publicSettings
  } = config.settings;
  return {
    settings: {
      ...publicSettings,
      whatsappConfigured: Boolean(String(whatsappNumber || '').replace(/\D/g, '')),
      capiConfigured: Boolean(String(metaAccessToken || '').trim()),
    },
    questions: config.questions,
  };
}

function validateQuestionAnswer(q, val) {
  const empty =
    val == null || (Array.isArray(val) ? val.length === 0 : String(val).trim() === '');
  if (empty) return q.required ? 'Esta pergunta é obrigatória.' : null;
  if (q.type === 'phone') {
    const d = String(val).replace(/\D/g, '');
    if (d.length < 10 || d.length > 15) {
      return 'Informe um telefone com DDD, ex.: (11) 99999-9999.';
    }
  }
  if (q.type === 'name' && String(val).trim().length < 2) {
    return 'Informe seu nome.';
  }
  return null;
}

function serveStaticFile(res, filePath) {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Não encontrado');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const headers = { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' };
  if (ext === '.webp' || ext === '.jpg' || ext === '.svg' || filePath.endsWith('.min.js')) {
    headers['Cache-Control'] = 'public, max-age=31536000, immutable';
  }
  res.writeHead(200, headers);
  fs.createReadStream(filePath).pipe(res);
}

export async function requestHandler(req, res) {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const rewritten = urlObj.searchParams.get('__route') || (typeof req.query?.__route === 'string' ? req.query.__route : '');
  const rawPathname = rewritten || urlObj.pathname;
  const pathname = (rawPathname.startsWith('/') ? rawPathname : `/${rawPathname}`).replace(/\/+$/, '') || '/';
  const method = (req.method || 'GET').toUpperCase();

  try {
    // ---------- API PÚBLICA ----------
    if (method === 'GET' && pathname === '/api/public/config') {
      return sendJson(res, 200, sanitizePublicConfig(readConfig()));
    }

    if (method === 'POST' && pathname === '/api/public/visit') {
      const stats = incrementVisits();
      return sendJson(res, 200, { ok: true, visits: stats.visits });
    }

    if (method === 'POST' && pathname === '/api/public/leads/progress') {
      const body = await readBody(req);
      const config = readConfig();
      const answers = body.answers && typeof body.answers === 'object' ? body.answers : {};
      const summary = evaluateLead(config.questions, answers);
      const phoneDigits = summary.phone.replace(/\D/g, '');
      if (phoneDigits.length < 10) {
        return sendJson(res, 200, { ok: false, skipped: true });
      }

      const leads = readLeads();
      const nowIso = new Date().toISOString();
      let token = typeof body.token === 'string' && body.token.trim() ? body.token.trim() : null;
      let existing = token ? leads.find((l) => l.token === token) : null;

      if (!existing) {
        token = crypto.randomBytes(16).toString('hex');
        existing = {
          id: crypto.randomUUID(),
          token,
          status: summary.isExcluded ? 'disqualified' : 'partial',
          leadType: summary.leadType,
          qualified: summary.isQualified,
          page: body.page || config.settings.pageSlug,
          answers,
          summary,
          utm: normalizeTracking(body.utm),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        leads.unshift(existing);
      } else {
        existing.answers = { ...existing.answers, ...answers };
        existing.summary = evaluateLead(config.questions, existing.answers);
        if (existing.status !== 'completed') {
          existing.status = existing.summary.isExcluded ? 'disqualified' : 'partial';
        }
        existing.leadType = existing.summary.leadType;
        existing.qualified = existing.summary.isQualified;
        existing.utm = normalizeTracking({ ...(existing.utm || {}), ...(body.utm || {}) });
        existing.updatedAt = nowIso;
      }

      writeLeads(leads);

      if (
        config.settings.googleSheetsWebhookUrl &&
        config.settings.syncPartialLeadsToSheets !== false
      ) {
        const snapshot = structuredClone(existing);
        const eventType =
          existing.status === 'disqualified' ? 'lead.disqualified' : 'lead.partial';
        const syncPromise = sendToGoogleSheets(
          config.settings.googleSheetsWebhookUrl,
          eventType,
          snapshot
        ).then((syncRes) => recordSheetsSyncResult(snapshot.id, syncRes));
        if (IS_SERVERLESS) {
          await syncPromise;
        }
      }

      return sendJson(res, 200, {
        ok: true,
        token: existing.token,
        leadId: existing.id,
        status: existing.status,
      });
    }

    if (method === 'POST' && pathname === '/api/public/leads') {
      const body = await readBody(req);
      const config = readConfig();
      const answers = body.answers && typeof body.answers === 'object' ? body.answers : {};

      for (const q of config.questions) {
        const val = answers[q.id] ?? answers[String(q.id)];
        const errMsg = validateQuestionAnswer(q, val);
        if (errMsg) {
          return sendJson(res, 400, { error: errMsg, questionId: q.id });
        }
      }

      const summary = evaluateLead(config.questions, answers);
      const leads = readLeads();
      const nowIso = new Date().toISOString();
      const token =
        typeof body.token === 'string' && body.token.trim()
          ? body.token.trim()
          : crypto.randomBytes(16).toString('hex');

      let record = leads.find((l) => l.token === token);
      const status = summary.isExcluded ? 'disqualified' : 'completed';

      if (!record) {
        record = {
          id: crypto.randomUUID(),
          token,
          status,
          leadType: summary.leadType,
          qualified: summary.isQualified,
          page: body.page || config.settings.pageSlug,
          answers,
          summary,
          utm: normalizeTracking(body.utm),
          createdAt: nowIso,
          updatedAt: nowIso,
          completedAt: nowIso,
        };
        leads.unshift(record);
      } else {
        record.answers = answers;
        record.summary = summary;
        record.status = status;
        record.leadType = summary.leadType;
        record.qualified = summary.isQualified;
        record.utm = normalizeTracking({ ...(record.utm || {}), ...(body.utm || {}) });
        record.updatedAt = nowIso;
        record.completedAt = nowIso;
      }

      writeLeads(leads);

      const backgroundTasks = [];

      if (config.settings.webhookUrl) {
        backgroundTasks.push(dispatchWebhook(config.settings.webhookUrl, 'lead.completed', record));
      }

      if (config.settings.googleSheetsWebhookUrl) {
        const snapshot = structuredClone(record);
        const eventType =
          record.status === 'disqualified' ? 'lead.disqualified' : 'lead.completed';
        backgroundTasks.push(
          sendToGoogleSheets(config.settings.googleSheetsWebhookUrl, eventType, snapshot).then(
            (syncRes) => recordSheetsSyncResult(snapshot.id, syncRes)
          )
        );
      }

      if (!summary.isExcluded && config.settings.metaAccessToken) {
        const forwarded = req.headers['x-forwarded-for'];
        const clientIp = Array.isArray(forwarded)
          ? forwarded[0]
          : String(forwarded || req.socket?.remoteAddress || '')
              .split(',')[0]
              .trim();
        backgroundTasks.push(
          sendMetaCapiLeadEvents(config.settings, record, body.meta || {}, clientIp)
        );
      }

      if (IS_SERVERLESS && backgroundTasks.length > 0) {
        await Promise.allSettled(backgroundTasks);
      }

      const whatsappUrl = summary.isExcluded
        ? null
        : buildWhatsAppUrl(config.settings, summary);

      return sendJson(res, 201, {
        ok: true,
        leadId: record.id,
        leadType: record.leadType,
        qualified: record.qualified,
        status: record.status,
        whatsappUrl,
      });
    }

    // ---------- AUTENTICAÇÃO ADMINISTRATIVA ----------
    if (method === 'GET' && pathname === '/api/admin/auth/me') {
      const session = verifySessionFromRequest(req);
      return sendJson(res, 200, { authenticated: Boolean(session) });
    }

    if (method === 'POST' && pathname === '/api/admin/auth/login') {
      const body = await readBody(req);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');

      if (!verifyAdminCredentials(username, password)) {
        await new Promise((r) => setTimeout(r, 350));
        return sendJson(res, 401, { ok: false, error: 'Usuário ou senha inválidos.' });
      }

      const token = createSessionToken(username);
      const cookie = buildSessionCookie(req, token, ADMIN_SESSION_TTL_SEC);
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': cookie });
    }

    if (method === 'POST' && pathname === '/api/admin/auth/logout') {
      const cookie = buildSessionCookie(req, '', 0);
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': cookie });
    }

    // Guarda obrigatória para TODAS as rotas administrativas
    if (pathname.startsWith('/api/admin/')) {
      const session = verifySessionFromRequest(req);
      if (!session) {
        return sendJson(res, 401, { error: 'Autenticação necessária.' });
      }
    }

    // ---------- API ADMINISTRATIVA ----------
    if (method === 'GET' && pathname === '/api/admin/leads') {
      const leads = readLeads();
      const stats = readStats();
      return sendJson(res, 200, { leads, visits: stats.visits || 0 });
    }

    if (method === 'DELETE' && pathname.startsWith('/api/admin/leads/')) {
      const id = decodeURIComponent(pathname.slice('/api/admin/leads/'.length));
      const leads = readLeads();
      const next = leads.filter((l) => l.id !== id);
      if (next.length === leads.length) {
        return sendJson(res, 404, { error: 'Lead não encontrado.' });
      }
      writeLeads(next);
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'GET' && pathname === '/api/admin/config') {
      return sendJson(res, 200, readConfig());
    }

    if (method === 'PUT' && pathname === '/api/admin/config') {
      const body = await readBody(req);
      const updated = writeConfig(body);
      return sendJson(res, 200, updated);
    }

    if (method === 'POST' && pathname === '/api/admin/sheets/test') {
      const body = await readBody(req);
      const config = readConfig();
      const targetUrl = String(
        body.url || config.settings.googleSheetsWebhookUrl || ''
      ).trim();
      if (!targetUrl) {
        return sendJson(res, 400, {
          ok: false,
          error: 'Cole primeiro a URL do Google Apps Script (/exec).',
        });
      }
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 12000);
        const resp = await fetch(targetUrl, {
          method: 'POST',
          redirect: 'follow',
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
          body: JSON.stringify({ action: 'ping' }),
          signal: controller.signal,
        });
        clearTimeout(timeout);
        const txt = await resp.text();
        let parsed = null;
        try {
          parsed = JSON.parse(txt);
        } catch {
          return sendJson(res, 502, {
            ok: false,
            error:
              'A URL não retornou JSON válido. Confirme se a implantação está como "App da Web" com acesso para "Qualquer pessoa".',
          });
        }
        if (!resp.ok || parsed.ok === false) {
          return sendJson(res, 502, {
            ok: false,
            error: parsed.error || `Erro HTTP ${resp.status}`,
          });
        }
        return sendJson(res, 200, {
          ok: true,
          message: parsed.message || 'Conexão validada com sucesso!',
          sheetName: parsed.sheetName,
          sheetGid: parsed.sheetGid,
        });
      } catch (err) {
        return sendJson(res, 502, {
          ok: false,
          error: err?.message || 'Erro ao conectar com o Apps Script.',
        });
      }
    }

    if (method === 'POST' && pathname === '/api/admin/sheets/sync-all') {
      const config = readConfig();
      const targetUrl = String(config.settings.googleSheetsWebhookUrl || '').trim();
      if (!targetUrl) {
        return sendJson(res, 400, {
          ok: false,
          error: 'Salve primeiro a URL do Google Apps Script nas configurações.',
        });
      }
      const leads = readLeads();
      const ordered = [...leads].reverse(); // Do mais antigo para o mais recente
      let synced = 0;
      let failed = 0;
      for (const item of ordered) {
        const ev =
          item.status === 'completed'
            ? 'lead.completed'
            : item.status === 'disqualified'
              ? 'lead.disqualified'
              : 'lead.partial';
        const resSync = await sendToGoogleSheets(targetUrl, ev, item);
        recordSheetsSyncResult(item.id, resSync);
        if (resSync.ok) synced++;
        else failed++;
      }
      return sendJson(res, 200, { ok: true, synced, failed, total: ordered.length });
    }

    if (pathname.startsWith('/api')) {
      return sendJson(res, 404, { error: 'Endpoint de API não encontrado.', pathname });
    }

    // ---------- ROTAS HTML / ESTÁTICOS ----------
    if (pathname === '/admin') {
      return serveStaticFile(res, path.join(PUBLIC_DIR, 'admin.html'));
    }

    if (
      pathname === '/' ||
      pathname === '/sala-secreta' ||
      pathname === '/sala-secreta/obrigado'
    ) {
      return serveStaticFile(res, path.join(PUBLIC_DIR, 'index.html'));
    }

    const safeRel = path.normalize(pathname).replace(/^(\.\.[\/\\])+/, '');
    const assetPath = path.join(PUBLIC_DIR, safeRel);
    if (assetPath.startsWith(PUBLIC_DIR) && fs.existsSync(assetPath)) {
      return serveStaticFile(res, assetPath);
    }

    return serveStaticFile(res, path.join(PUBLIC_DIR, 'index.html'));
  } catch (err) {
    console.error('[Server Error]', err);
    return sendJson(res, 500, { error: err?.message || 'Erro interno no servidor.' });
  }
}

export default requestHandler;

if (!IS_SERVERLESS) {
  // Garante criação dos arquivos iniciais de dados ao iniciar localmente/VPS
  readConfig();
  readLeads();
  readStats();

  const server = http.createServer(requestHandler);

  function startServer(port) {
    server.once('error', (err) => {
      if (err && err.code === 'EADDRINUSE' && !process.env.PORT) {
        startServer(port + 1);
      } else {
        throw err;
      }
    });
    server.listen(port, () => {
      console.log(`Formulário Sala Secreta rodando em http://localhost:${port}/sala-secreta`);
      console.log(`Painel administrativo disponível em http://localhost:${port}/admin`);
    });
  }

  startServer(PORT);
}
