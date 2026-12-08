/* Formulário interativo Sala Secreta — hidratado sobre Hero SSR para LCP ultrarrápido. */
(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const app = $('#app');
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const EXCLUDED_SEGMENT = /seguros|cons[oó]rcio|im[oó]veis/i;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DEFAULT_HERO = '/assets/hero.jpg';

  const FALLBACK_CONFIG = {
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
      heroImage: DEFAULT_HERO,
      heroImageAlt: 'Equipe da Fazendo Acontecer que conduz a Sala Secreta',
      pageSlug: 'sala-secreta',
      autoRedirectWhatsApp: true,
      redirectSeconds: 5,
      pixelId: '1049112404466926',
      clarityId: '',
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

  let S = { ...FALLBACK_CONFIG.settings };
  let Q = FALLBACK_CONFIG.questions.map((q) => ({ ...q }));
  let idx = -1;
  const answers = {};
  let busy = false;
  let submitting = false;
  let progressTimer = null;

  const lead = { token: null, id: null };
  let progressChain = Promise.resolve();

  function getCookie(name) {
    const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
    return match ? decodeURIComponent(match[1]) : '';
  }

  // Captura UTMs e IDs de Campanha, Conjunto e Anúncio (Meta Ads / Google Ads)
  const utm = (() => {
    const params = new URLSearchParams(window.location.search);
    const readParam = (...names) => {
      for (const n of names) {
        const val = params.get(n);
        if (val && val.trim()) return val.trim();
      }
      return '';
    };

    let stored = {};
    try {
      stored = JSON.parse(sessionStorage.getItem('fa_tracking_params') || '{}') || {};
    } catch {
      stored = {};
    }

    const fresh = {
      utm_source: readParam('utm_source'),
      utm_medium: readParam('utm_medium'),
      utm_campaign: readParam('utm_campaign'),
      utm_content: readParam('utm_content'),
      utm_term: readParam('utm_term'),
      campaign_id: readParam('campaign_id', 'meta_campanha', 'campanha', 'Campanha', 'utm_campaign'),
      adset_id: readParam('adset_id', 'meta_conjunto', 'conjunto', 'Conjunto', 'utm_adset', 'utm_medium'),
      ad_id: readParam('ad_id', 'meta_anuncio', 'anuncio', 'Anuncio', 'Anúncio', 'utm_ad', 'utm_content'),
      fbclid: readParam('fbclid'),
      gclid: readParam('gclid'),
      fbc: getCookie('_fbc'),
      fbp: getCookie('_fbp'),
    };

    const merged = { ...stored };
    for (const [k, v] of Object.entries(fresh)) {
      if (v) merged[k] = v;
    }
    if (document.referrer && !merged.referrer) {
      merged.referrer = document.referrer;
    }

    try {
      sessionStorage.setItem('fa_tracking_params', JSON.stringify(merged));
    } catch {
      // Ignora
    }

    return merged;
  })();

  /* ---------- Helpers de DOM ---------- */

  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) {
      if (c == null || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  function icon(paths, size = 18) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of [].concat(paths)) {
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', d);
      svg.append(p);
    }
    return svg;
  }

  const ICON = {
    arrow: 'M5 12h14M13 6l6 6-6 6',
    back: 'M19 12H5M11 18l-6-6 6-6',
    check: 'M5 12.5l4.5 4.5L19 7',
    chat: 'M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.4A8.4 8.4 0 1 1 21 11.5z',
    clock: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7v5l3 2'],
  };

  /* ---------- Tema dinâmico ---------- */

  function hexToRgb(hex) {
    const clean = String(hex || '').replace('#', '').trim();
    if (!/^[0-9a-f]{6}$/i.test(clean)) return null;
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }

  function luminance(rgb) {
    return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  }

  function darkenHex(hex, factor = 0.88) {
    const rgb = hexToRgb(hex);
    if (!rgb) return hex;
    const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return `#${toHex(rgb[0] * factor)}${toHex(rgb[1] * factor)}${toHex(rgb[2] * factor)}`;
  }

  function applyTheme(settings) {
    const root = document.documentElement;
    if (settings.colorBg) {
      root.style.setProperty('--bg', settings.colorBg);
      const bgRgb = hexToRgb(settings.colorBg);
      const isLight = bgRgb ? luminance(bgRgb) > 0.55 : false;
      root.classList.toggle('lp-light', isLight);
      root.style.colorScheme = isLight ? 'light' : 'dark';
    }
    if (settings.colorText) {
      root.style.setProperty('--text', settings.colorText);
    }
    if (settings.colorAccent) {
      root.style.setProperty('--accent', settings.colorAccent);
      root.style.setProperty('--accent-hover', darkenHex(settings.colorAccent, 0.86));
      const acRgb = hexToRgb(settings.colorAccent);
      if (acRgb) {
        root.style.setProperty('--accent-ink', luminance(acRgb) > 0.54 ? '#090d0a' : '#ffffff');
        root.style.setProperty('--accent-soft', `rgba(${acRgb[0]}, ${acRgb[1]}, ${acRgb[2]}, 0.14)`);
        root.style.setProperty('--accent-glow', `rgba(${acRgb[0]}, ${acRgb[1]}, ${acRgb[2]}, 0.34)`);
      }
    }
    if (settings.brandName && $('#brand').textContent !== settings.brandName) {
      $('#brand').textContent = settings.brandName;
    }
    if (settings.title && document.title !== settings.title) {
      document.title = settings.title;
    }
    if (settings.privacyTitle) {
      $('#privacyDialogTitle').textContent = settings.privacyTitle;
    }
    if (settings.privacyText) {
      $('#privacyDialogBody').textContent = settings.privacyText;
    }
  }

  /* ---------- Rastreamento Meta Pixel (PageView, Lead e Lead A/B/C/D) ---------- */

  const LEAD_VALUES = { A: 600, B: 300, C: 100, D: 1 };
  const pixel = { active: false };
  const clarity = { active: false };

  function generateExternalId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return `ss_${window.crypto.randomUUID()}`;
    }
    return `ss_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }

  function loadTrackers() {
    if (S.pixelId && !pixel.active) {
      pixel.active = true;
      const n = (window.fbq = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
      });
      if (!window._fbq) window._fbq = n;
      n.push = n;
      n.loaded = true;
      n.version = '2.0';
      n.queue = [];
      const s = document.createElement('script');
      s.async = true;
      s.src = 'https://connect.facebook.net/en_US/fbevents.js';
      document.head.append(s);
      window.fbq('init', S.pixelId);
      window.fbq('track', 'PageView');
    }
    if (S.clarityId && !clarity.active) {
      clarity.active = true;
      window.clarity =
        window.clarity ||
        function () {
          (window.clarity.q = window.clarity.q || []).push(arguments);
        };
      const s = document.createElement('script');
      s.async = true;
      s.src = `https://www.clarity.ms/tag/${S.clarityId}`;
      document.head.append(s);
    }
  }

  // Carrega o Pixel na primeira interação do usuário ou após o LCP/load (sem travar o mobile)
  function scheduleTrackers() {
    let triggered = false;
    const run = () => {
      if (triggered) return;
      triggered = true;
      for (const ev of ['pointerdown', 'keydown', 'scroll']) {
        window.removeEventListener(ev, run);
      }
      loadTrackers();
    };
    for (const ev of ['pointerdown', 'keydown', 'scroll']) {
      window.addEventListener(ev, run, { once: true, passive: true });
    }
    const afterLoad = () => setTimeout(run, 3800);
    if (document.readyState === 'complete') afterLoad();
    else window.addEventListener('load', afterLoad, { once: true });
  }

  function classifyLeadTypeLocal() {
    if (isExcludedSegment()) return 'D';
    const r = answerOf(revenueQ()).trim().toLowerCase();
    if (!r) return 'D';
    if (r.includes('acima de r$ 100') || r.includes('acima de 100') || r.includes('300 mil')) {
      return 'A';
    }
    if (r.includes('50 mil') && (r.includes('99') || r.includes('100'))) {
      return 'B';
    }
    if (r.includes('35 mil') && (r.includes('49') || r.includes('50'))) {
      return 'C';
    }
    return 'D';
  }

  function trackLeadEvents(leadType, externalId) {
    loadTrackers();
    if (!pixel.active || typeof window.fbq !== 'function') return;

    const classe = ['A', 'B', 'C', 'D'].includes(leadType) ? leadType : classifyLeadTypeLocal();
    const baseId = String(externalId || generateExternalId());

    const phoneQ = profileQ('phone', /whatsapp|telefone/i);
    const nameQ = profileQ('name', /seu nome/i);
    const rawDigits = answerOf(phoneQ).replace(/\D/g, '');
    const ph = rawDigits.length === 10 || rawDigits.length === 11 ? `55${rawDigits}` : rawDigits;
    const fullName = answerOf(nameQ).trim().toLowerCase();
    const nameParts = fullName ? fullName.split(/\s+/) : [];
    const matching = { external_id: baseId };
    if (ph) matching.ph = ph;
    if (nameParts[0]) matching.fn = nameParts[0];
    if (nameParts.length > 1) matching.ln = nameParts.slice(1).join(' ');
    if (S.pixelId) {
      window.fbq('init', S.pixelId, matching);
    }

    const params = {
      currency: 'BRL',
      value: LEAD_VALUES[classe] || 1,
      lead_class: classe,
      content_name: S.offerName || 'Sala Secreta',
    };

    window.fbq('track', 'PageView');
    window.fbq('track', 'Lead', params, { eventID: baseId });
    window.fbq('trackCustom', `Lead ${classe}`, params, { eventID: `${baseId}_${classe}` });
  }

  /* ---------- Transição e progresso (GPU-composited via scaleX) ---------- */

  function swap(build) {
    const old = app.firstElementChild;
    const show = () => {
      const next = build();
      next.classList.add('screen');
      app.replaceChildren(next);
      void next.offsetWidth;
      next.classList.add('in');

      const focusEl = next.querySelector('[data-autofocus]') || next.querySelector('h1, h2');
      if (focusEl) {
        if (!focusEl.hasAttribute('tabindex') && /^H\d$/.test(focusEl.tagName)) {
          focusEl.setAttribute('tabindex', '-1');
        }
        const isField = focusEl.matches('input, textarea');
        if (!isField || window.matchMedia('(pointer: fine)').matches) {
          focusEl.focus({ preventScroll: true });
        }
      }
      window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
      busy = false;
    };

    busy = true;
    if (old && !reducedMotion) {
      old.classList.add('leaving');
      setTimeout(show, 200);
    } else {
      show();
    }
  }

  function setProgress() {
    const bar = $('#progressBar');
    const wrap = $('#progress');
    const count = $('#stepCount');
    if (idx < 0 || idx >= Q.length) {
      wrap.classList.toggle('on', idx >= Q.length);
      bar.style.transform = idx >= Q.length ? 'scaleX(1)' : 'scaleX(0)';
      count.textContent = '';
      return;
    }
    wrap.classList.add('on');
    const ratio = Math.min(1, idx / Q.length + 1 / Q.length / 2);
    bar.style.transform = `scaleX(${ratio})`;
    count.textContent = '';
  }

  /* ---------- Validação e formatação ---------- */

  function isEmpty(v) {
    return v == null || (Array.isArray(v) ? v.length === 0 : String(v).trim() === '');
  }

  function validate(q, v) {
    if (isEmpty(v)) return q.required ? 'Esta pergunta é obrigatória.' : null;
    switch (q.type) {
      case 'name':
        if (String(v).trim().length < 2) return 'Informe seu nome.';
        break;
      case 'email':
        if (!EMAIL_RE.test(String(v).trim())) return 'Informe um e-mail válido.';
        break;
      case 'phone': {
        const d = String(v).replace(/\D/g, '');
        if (d.length < 10 || d.length > 15) {
          return 'Informe um telefone com DDD, ex.: (11) 99999-9999.';
        }
        break;
      }
      case 'text':
        if (String(v).length > 500) return 'Resposta muito longa (máx. 500 caracteres).';
        break;
    }
    return null;
  }

  function formatPhoneInput(value) {
    const raw = value.trim();
    if (raw.startsWith('+')) return raw;
    const d = raw.replace(/\D/g, '').slice(0, 11);
    if (d.length <= 2) return d.length ? `(${d}` : '';
    if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  }

  /* ---------- Perfil do cliente ideal ---------- */

  const profileQ = (key, labelRe) =>
    Q.find((x) => x.key === key) || Q.find((x) => labelRe.test(x.label || ''));
  const answerOf = (q) => {
    const v = q ? answers[q.id] : '';
    return Array.isArray(v) ? v.join(' ') : String(v || '');
  };
  const segmentQ = () => profileQ('segment', /vende pela internet|o que a sua empresa vende/i);
  const revenueQ = () => profileQ('revenue', /faturamento mensal aproximado/i);
  const isExcludedSegment = () => EXCLUDED_SEGMENT.test(answerOf(segmentQ()));

  /* ---------- Salvamento progressivo de lead parcial ---------- */

  function hasPhone() {
    return Q.some((q) => q.type === 'phone' && !validate(q, answers[q.id]) && !isEmpty(answers[q.id]));
  }

  function saveProgress() {
    if (!hasPhone()) return progressChain;
    const snapshot = { ...answers };
    progressChain = progressChain.then(async () => {
      try {
        const res = await fetch('/api/public/leads/progress', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            answers: snapshot,
            consent: true,
            page: S.pageSlug || 'sala-secreta',
            token: lead.token,
            utm,
          }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.token) {
          lead.token = data.token;
          lead.id = data.leadId;
        }
      } catch {
        // Sem conexão momentânea: o envio final grava tudo
      }
    });
    return progressChain;
  }

  function queueProgress() {
    clearTimeout(progressTimer);
    progressTimer = setTimeout(saveProgress, 700);
  }

  /* ---------- Telas ---------- */

  function metaLine(text) {
    return h('p', { class: 'hero-meta' }, icon(ICON.clock, 18), text);
  }

  function buildHeroMedia() {
    if (!S.heroImage) return null;
    if (S.heroImage === DEFAULT_HERO) {
      return h(
        'figure',
        { class: 'hero-media' },
        h(
          'picture',
          {},
          h('source', {
            type: 'image/webp',
            srcset: '/assets/hero-480.webp 480w, /assets/hero-680.webp 680w, /assets/hero-920.webp 920w',
            sizes: '(max-width: 900px) calc(100vw - 40px), 460px',
          }),
          h('img', {
            class: 'hero-img',
            src: DEFAULT_HERO,
            alt: S.heroImageAlt || '',
            width: '720',
            height: '720',
            decoding: 'async',
            fetchpriority: 'high',
          })
        )
      );
    }
    return h(
      'figure',
      { class: 'hero-media' },
      h('img', {
        class: 'hero-img',
        src: S.heroImage,
        alt: S.heroImageAlt || '',
        width: '720',
        height: '720',
        decoding: 'async',
        fetchpriority: 'high',
      })
    );
  }

  function introScreen() {
    const minutes = Math.max(1, Math.round(Q.length * 0.25));
    const metaText = S.introMeta
      ? S.introMeta.replace(/\{total\}/gi, String(Q.length)).replace(/\{minutos\}/gi, String(minutes))
      : '';

    const text = h(
      'div',
      { class: 'hero-text' },
      h('h1', { class: 'hero-title', text: S.title }),
      S.subtitle ? h('p', { class: 'hero-sub', text: S.subtitle }) : null,
      h(
        'button',
        {
          type: 'button',
          class: 'btn primary',
          onclick: () => go(0),
        },
        S.startButton,
        h('span', { class: 'arrow' }, icon(ICON.arrow))
      ),
      metaText ? metaLine(metaText) : null
    );

    const media = buildHeroMedia();
    if (!media) {
      return h('section', { class: 'hero' }, text);
    }
    return h('section', { class: 'hero has-img' }, text, media);
  }

  function syncPreRenderedHero() {
    if (idx !== -1) return;
    const titleEl = $('#heroTitle');
    const subEl = $('#heroSub');
    const startBtn = $('#heroStartBtn');
    const metaEl = $('#heroMetaText');
    const imgEl = $('#heroImg');
    if (titleEl && S.title) titleEl.textContent = S.title;
    if (subEl && S.subtitle != null) subEl.textContent = S.subtitle;
    if (startBtn && S.startButton) startBtn.textContent = S.startButton;
    if (metaEl && S.introMeta) metaEl.textContent = S.introMeta;
    if (imgEl && S.heroImage && S.heroImage !== DEFAULT_HERO) {
      const pic = imgEl.closest('picture');
      if (pic) pic.querySelectorAll('source').forEach((s) => s.remove());
      imgEl.src = S.heroImage;
      if (S.heroImageAlt) imgEl.alt = S.heroImageAlt;
    }
  }

  function outOfProfileScreen() {
    return h(
      'section',
      { class: 'done hero' },
      h('div', { class: 'icon' }, icon(ICON.check, 28)),
      h('h2', { class: 'hero-title', text: 'Obrigado pelo interesse!' }),
      h('p', {
        class: 'hero-sub',
        text: 'No momento, este diagnóstico é voltado a empresas que vendem serviços online, mentorias, consultorias e infoprodutos. Por isso, não vamos seguir com o agendamento.',
      })
    );
  }

  function endOutOfProfile() {
    saveProgress();
    idx = Q.length;
    setProgress();
    swap(outOfProfileScreen);
    if (clarity.active && typeof window.clarity === 'function') {
      window.clarity('event', 'fora_do_perfil');
    }
  }

  function doneScreen(url) {
    const redirectSeconds = Math.max(1, Number(S.redirectSeconds) || 5);
    const shouldAutoRedirect = Boolean(url && S.autoRedirectWhatsApp !== false);

    const retry = url
      ? h(
          'a',
          {
            class: 'btn primary wa retry show',
            href: url,
            rel: 'noopener',
          },
          icon(ICON.chat, 20),
          S.retryButton || 'Abrir o WhatsApp agora'
        )
      : null;

    const countdown = shouldAutoRedirect
      ? h('span', { class: 'countdown', text: String(redirectSeconds) })
      : null;

    const el = h(
      'section',
      { class: 'done hero' },
      h('div', { class: 'icon' }, icon(ICON.check, 28)),
      h('h2', { class: 'hero-title', text: url ? S.redirectTitle : 'Obrigado!' }),
      h('p', { class: 'hero-sub', text: url ? S.redirectText : S.noWhatsappText }),
      shouldAutoRedirect
        ? h(
            'p',
            { class: 'redirect-note', 'aria-live': 'polite' },
            'Abrindo o WhatsApp em ',
            countdown,
            ' s…'
          )
        : null,
      retry,
      url
        ? h('p', {
            class: 'small',
            text: 'Se o WhatsApp não abrir sozinho, toque no botão acima.',
          })
        : null
    );

    if (countdown) {
      let left = redirectSeconds;
      const t = setInterval(() => {
        left -= 1;
        countdown.textContent = String(Math.max(left, 0));
        if (left <= 0) clearInterval(t);
      }, 1000);
    }

    return el;
  }

  function openWhatsApp(url) {
    try {
      window.location.assign(url);
    } catch {
      window.location.href = url;
    }
  }

  function questionScreen(i) {
    const q = Q[i];
    const isLast = i === Q.length - 1;
    const titleId = `q-${q.id}-title`;
    const err = h('p', { class: 'error', role: 'alert', id: `q-${q.id}-err` });
    let body;

    const next = () => {
      const msg = validate(q, answers[q.id]);
      if (msg) {
        err.textContent = msg;
        return;
      }
      if (q === segmentQ() && isExcludedSegment()) {
        endOutOfProfile();
        return;
      }
      if (isLast) {
        finish(err, nextBtn);
      } else {
        saveProgress();
        go(i + 1);
      }
    };

    if (q.type === 'single' || q.type === 'multiple') {
      const multi = q.type === 'multiple';
      const group = h('div', {
        class: 'options',
        role: multi ? 'group' : 'radiogroup',
        'aria-labelledby': titleId,
      });

      const buttons = (q.options || []).map((opt, oi) => {
        const selected = multi
          ? (answers[q.id] || []).includes(opt)
          : answers[q.id] === opt;

        const btn = h(
          'button',
          {
            type: 'button',
            class: `option${multi ? ' multi' : ''}`,
            role: multi ? 'checkbox' : 'radio',
            'aria-checked': String(selected),
            'data-autofocus': oi === 0 ? true : null,
            onclick: () => {
              if (busy) return;
              err.textContent = '';
              if (multi) {
                const cur = new Set(answers[q.id] || []);
                cur.has(opt) ? cur.delete(opt) : cur.add(opt);
                answers[q.id] = q.options.filter((o) => cur.has(o));
                btn.setAttribute('aria-checked', String(cur.has(opt)));
              } else {
                answers[q.id] = opt;
                buttons.forEach((b) => b.setAttribute('aria-checked', String(b === btn)));
                if (!isLast) {
                  setTimeout(() => {
                    if (idx === i) next();
                  }, 320);
                }
              }
            },
          },
          h(
            'span',
            { class: 'key' },
            h('span', { class: 'letter', text: String.fromCharCode(65 + (oi % 26)) }),
            h('span', { class: 'check' }, icon(ICON.check, 16))
          ),
          h('span', { text: opt })
        );
        return btn;
      });

      group.append(...buttons);
      body = [
        group,
        multi ? h('p', { class: 'field-hint', text: 'Selecione uma ou mais opções.' }) : null,
      ];
    } else {
      const attrs = {
        class: 'field',
        id: `q-${q.id}`,
        'aria-labelledby': titleId,
        'aria-describedby': `q-${q.id}-err`,
        'aria-required': q.required ? 'true' : null,
        placeholder: q.placeholder || '',
        'data-autofocus': true,
        maxlength:
          q.type === 'email' ? '254' : q.type === 'name' ? '120' : q.type === 'phone' ? '25' : '500',
        type: 'text',
        autocomplete: 'off',
      };

      if (q.type === 'name') {
        Object.assign(attrs, { autocomplete: 'name', autocapitalize: 'words' });
      }
      if (q.type === 'email') {
        Object.assign(attrs, {
          type: 'email',
          autocomplete: 'email',
          inputmode: 'email',
          autocapitalize: 'off',
        });
      }
      if (q.type === 'phone') {
        Object.assign(attrs, { type: 'tel', autocomplete: 'tel', inputmode: 'tel' });
      }

      const input = h('input', attrs);
      input.value = answers[q.id] || '';
      input.addEventListener('input', () => {
        if (q.type === 'phone') {
          const atEnd = input.selectionStart === input.value.length;
          const formatted = formatPhoneInput(input.value);
          if (atEnd && formatted !== input.value) input.value = formatted;
        }
        answers[q.id] = input.value;
        if (q.type === 'phone') {
          const digits = input.value.replace(/\D/g, '');
          if (/^(?:55)?[1-9]{2}9\d{8}$/.test(digits)) queueProgress();
        }
        err.textContent = '';
      });
      if (q.type === 'phone') {
        input.addEventListener('change', saveProgress);
      }
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          next();
        }
      });
      body = [input];
    }

    const nextBtn = h(
      'button',
      {
        type: 'button',
        class: `btn primary${isLast ? ' wa' : ''}`,
        onclick: next,
      },
      isLast
        ? [icon(ICON.chat, 20), S.finishButton || 'Falar no WhatsApp']
        : [S.nextButton || 'Continuar', h('span', { class: 'arrow' }, icon(ICON.arrow))]
    );

    const backBtn = h(
      'button',
      {
        type: 'button',
        class: 'btn ghost',
        onclick: () => !busy && !submitting && go(i - 1),
      },
      icon(ICON.back),
      S.backButton || 'Voltar'
    );

    const hintKey =
      q.type === 'single' || q.type === 'multiple'
        ? null
        : h('span', { class: 'kbd-hint' }, 'Pressione ', h('b', {}, 'Enter ↵'));

    return h(
      'section',
      { class: 'q' },
      q.required ? null : h('p', { class: 'q-meta' }, h('span', { class: 'tag', text: 'Opcional' })),
      h('h2', { class: 'q-title', id: titleId, text: q.label }),
      q.help ? h('p', { class: 'q-help', text: q.help }) : null,
      h(
        'div',
        { class: 'q-body' },
        body,
        err,
        h('div', { class: 'nav' }, backBtn, h('span', { class: 'spacer' }), hintKey, nextBtn)
      )
    );
  }

  function go(nextIdx) {
    if (busy) return;
    idx = nextIdx;
    setProgress();
    swap(() => (nextIdx < 0 ? introScreen() : questionScreen(nextIdx)));
  }

  async function finish(err, btn) {
    if (submitting) return;
    if (isExcludedSegment()) {
      submitting = true;
      endOutOfProfile();
      return;
    }

    submitting = true;
    btn.disabled = true;
    const labelNode = btn.lastChild;
    const prevLabel = labelNode.textContent;
    labelNode.textContent = 'Enviando…';

    try {
      await saveProgress();
      const externalId = lead.token || generateExternalId();
      const eventTime = Math.floor(Date.now() / 1000);
      const res = await fetch('/api/public/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers,
          consent: true,
          page: S.pageSlug || 'sala-secreta',
          token: lead.token,
          utm,
          meta: {
            externalId,
            eventTime,
            eventSourceUrl: window.location.href,
            userAgent: navigator.userAgent,
            fbc: getCookie('_fbc') || utm.fbc || '',
            fbp: getCookie('_fbp') || utm.fbp || '',
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.questionId) {
          const qi = Q.findIndex((q) => q.id === data.questionId);
          if (qi >= 0 && qi !== idx) {
            submitting = false;
            go(qi);
            return;
          }
        }
        throw new Error(data.error || 'Não foi possível enviar suas respostas. Tente novamente.');
      }

      idx = Q.length;
      setProgress();
      swap(() => doneScreen(data.whatsappUrl));

      const slug = S.pageSlug || 'sala-secreta';
      try {
        window.history.replaceState(null, '', `/${slug}/obrigado`);
      } catch {
        // Ignora
      }

      trackLeadEvents(data.leadType || classifyLeadTypeLocal(), externalId);

      const waitSeconds = Math.max(1, Number(S.redirectSeconds) || 5);
      if (data.whatsappUrl && S.autoRedirectWhatsApp !== false) {
        await new Promise((resolve) => setTimeout(resolve, waitSeconds * 1000));
        openWhatsApp(data.whatsappUrl);
      }
    } catch (e) {
      err.textContent =
        e.message || 'Falha de conexão. Verifique sua internet e tente novamente.';
      btn.disabled = false;
      labelNode.textContent = prevLabel;
      submitting = false;
    }
  }

  /* ---------- Modal de Privacidade ---------- */

  function setupPrivacyDialog() {
    const link = $('#privacyLink');
    const dialog = $('#privacyDialog');
    const closeBtn = $('#privacyClose');

    link.addEventListener('click', () => {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    });

    closeBtn.addEventListener('click', () => {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    });

    dialog.addEventListener('click', (e) => {
      if (e.target === dialog && typeof dialog.close === 'function') {
        dialog.close();
      }
    });
  }

  /* ---------- Inicialização imediata (zero espera por API para interatividade) ---------- */

  function init() {
    setupPrivacyDialog();
    applyTheme(S);

    // Hidrata instantaneamente o botão pré-renderizado na Hero SSR
    const preStartBtn = $('#heroStartBtn');
    if (preStartBtn) {
      preStartBtn.addEventListener('click', () => go(0));
    } else {
      go(-1);
    }

    scheduleTrackers();

    // Atualiza configurações remotas e registra visita em segundo plano após render inicial
    const syncRemote = () => {
      fetch('/api/public/config?pagina=sala-secreta')
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!data) return;
          if (data.settings) S = { ...S, ...data.settings };
          if (Array.isArray(data.questions) && data.questions.length > 0) Q = data.questions;
          applyTheme(S);
          syncPreRenderedHero();
        })
        .catch(() => {});

      fetch('/api/public/visit', { method: 'POST', keepalive: true }).catch(() => {});
    };

    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(syncRemote, { timeout: 1500 });
    } else {
      setTimeout(syncRemote, 300);
    }
  }

  init();
})();
