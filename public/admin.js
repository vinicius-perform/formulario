(() => {
  'use strict';

  const $ = (s) => document.querySelector(s);
  let allLeads = [];
  let visitsCount = 0;
  let currentConfig = null;

  function showLoginPopup(focusUser = true) {
    $('#adminWrap').hidden = true;
    $('#loginOverlay').hidden = false;
    $('#loginPass').value = '';
    if (focusUser) {
      setTimeout(() => $('#loginUser')?.focus(), 30);
    }
  }

  function showAdminPanel() {
    $('#loginOverlay').hidden = true;
    $('#adminWrap').hidden = false;
  }

  async function adminFetch(url, options = {}) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      ...options,
    });
    if (res.status === 401) {
      showLoginPopup(true);
      throw new Error('Sessão expirada. Faça login novamente.');
    }
    return res;
  }

  function showToast(text) {
    const el = $('#toast');
    el.textContent = text;
    el.hidden = false;
    setTimeout(() => {
      el.hidden = true;
    }, 3500);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatDate(iso) {
    if (!iso) return '-';
    return new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso));
  }

  function renderStats() {
    const total = allLeads.length;
    const completed = allLeads.filter((l) => l.status === 'completed').length;
    const qualified = allLeads.filter((l) => l.qualified).length;
    const partial = allLeads.filter((l) => l.status === 'partial').length;

    $('#statsGrid').innerHTML = `
      <div class="stat-card">
        <div class="stat-label">Visitas na página</div>
        <div class="stat-value">${visitsCount}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Total de leads</div>
        <div class="stat-value">${total}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Completos / Qualificados</div>
        <div class="stat-value">${completed} / ${qualified}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Parciais (WhatsApp)</div>
        <div class="stat-value">${partial}</div>
      </div>
    `;
  }

  function getLeadType(lead) {
    const t = lead.leadType || lead.summary?.leadType || '';
    if (t) return String(t).toUpperCase();
    if (lead.status === 'disqualified') return 'D';
    const r = String(lead.summary?.revenue || '').toLowerCase();
    if (!r) return '';
    if (r.includes('acima de r$ 100') || r.includes('300 mil')) return 'A';
    if (r.includes('50 mil')) return 'B';
    if (r.includes('35 mil')) return 'C';
    return 'D';
  }

  function getFilteredLeads() {
    const q = $('#searchInput').value.trim().toLowerCase();
    const status = $('#statusFilter').value;
    const typeFilter = $('#typeFilter').value;
    return allLeads.filter((l) => {
      if (status !== 'all' && l.status !== status) return false;
      if (typeFilter !== 'all' && getLeadType(l) !== typeFilter) return false;
      if (!q) return true;
      const s = l.summary || {};
      const hay = `${s.name || ''} ${s.phone || ''} ${s.segment || ''} ${s.revenue || ''} ${getLeadType(l)}`.toLowerCase();
      return hay.includes(q);
    });
  }

  function renderLeads() {
    const list = getFilteredLeads();
    const container = $('#leadsList');

    if (list.length === 0) {
      container.innerHTML = '<div class="empty">Nenhum lead encontrado ainda.</div>';
      return;
    }

    container.innerHTML = list
      .map((l) => {
        const s = l.summary || {};
        const statusLabel =
          l.status === 'completed'
            ? 'Completo'
            : l.status === 'partial'
              ? 'Parcial'
              : 'Fora do perfil';
        const leadType = getLeadType(l);
        const typeBadge = leadType
          ? `<span class="badge type-${escapeHtml(leadType)}">Lead ${escapeHtml(leadType)}</span>`
          : '';
        const qualBadge = l.qualified
          ? '<span class="badge qualified">Qualificado (≥ R$ 50k)</span>'
          : '';
        const sheetsBadge = l.sheetsSync
          ? l.sheetsSync.ok
            ? `<span class="badge sheets-ok">Planilha ✓${l.sheetsSync.row ? ` (linha ${l.sheetsSync.row})` : ''}</span>`
            : `<span class="badge sheets-err" title="${escapeHtml(l.sheetsSync.error || '')}">Planilha: erro</span>`
          : '';
        const phoneDigits = String(s.phone || '').replace(/\D/g, '');
        const waHref = phoneDigits ? `https://wa.me/55${phoneDigits.replace(/^55/, '')}` : '';

        return `
          <div class="lead-card">
            <div>
              <div class="lead-head">
                <strong>${escapeHtml(s.name || 'Lead sem nome ainda')}</strong>
                ${typeBadge}
                <span class="badge ${escapeHtml(l.status)}">${statusLabel}</span>
                ${qualBadge}
                ${sheetsBadge}
                <span style="font-size:12.5px;color:#646f84">${formatDate(l.createdAt)}</span>
              </div>
              <div class="lead-meta">
                <span><strong>WhatsApp:</strong> ${
                  waHref
                    ? `<a href="${waHref}" target="_blank" rel="noopener">${escapeHtml(s.phone)}</a>`
                    : escapeHtml(s.phone || '-')
                }</span>
                ${s.segment ? `<span><strong>Segmento:</strong> ${escapeHtml(s.segment)}</span>` : ''}
                ${s.revenue ? `<span><strong>Faturamento:</strong> ${escapeHtml(s.revenue)}</span>` : ''}
                ${s.closing ? `<span><strong>Fechamento:</strong> ${escapeHtml(s.closing)}</span>` : ''}
                ${s.traffic ? `<span><strong>Tráfego:</strong> ${escapeHtml(s.traffic)}</span>` : ''}
                ${s.partners ? `<span><strong>Sócios:</strong> ${escapeHtml(s.partners)}</span>` : ''}
                ${l.utm?.campaign_id ? `<span><strong>ID Campanha:</strong> ${escapeHtml(l.utm.campaign_id)}</span>` : ''}
                ${l.utm?.adset_id ? `<span><strong>ID Conjunto:</strong> ${escapeHtml(l.utm.adset_id)}</span>` : ''}
                ${l.utm?.ad_id ? `<span><strong>ID Anúncio:</strong> ${escapeHtml(l.utm.ad_id)}</span>` : ''}
              </div>
            </div>
            <div>
              <button type="button" class="btn-danger" data-delete-id="${escapeHtml(l.id)}">
                Excluir
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    container.querySelectorAll('[data-delete-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-delete-id');
        try {
          const res = await adminFetch(`/api/admin/leads/${encodeURIComponent(id)}`, {
            method: 'DELETE',
          });
          if (res.ok) {
            allLeads = allLeads.filter((l) => l.id !== id);
            renderStats();
            renderLeads();
            showToast('Lead removido.');
          }
        } catch {
          // Redirecionado para login em caso de 401
        }
      });
    });
  }

  function populateConfigForm(cfg) {
    const s = cfg.settings || {};
    $('#cfgBrand').value = s.brandName || '';
    $('#cfgWhatsapp').value = s.whatsappNumber || '';
    $('#cfgTitle').value = s.title || '';
    $('#cfgSubtitle').value = s.subtitle || '';
    $('#cfgStartBtn').value = s.startButton || '';
    $('#cfgFinishBtn').value = s.finishButton || '';
    $('#cfgHeroImg').value = s.heroImage || '';
    $('#cfgBg').value = s.colorBg || '#f4f8fd';
    $('#cfgAccent').value = s.colorAccent || '#0b4fb3';
    $('#cfgWaTemplate').value = s.whatsappMessageTemplate || '';
    $('#cfgPixel').value = s.pixelId || '';
    $('#cfgMetaToken').value = s.metaAccessToken || '';
    $('#cfgClarity').value = s.clarityId || '';
    $('#cfgSheetsUrl').value = s.googleSheetsWebhookUrl || '';
    $('#cfgSyncPartial').checked = s.syncPartialLeadsToSheets !== false;
    $('#cfgWebhook').value = s.webhookUrl || '';
    $('#cfgPrivacy').value = s.privacyText || '';
    $('#cfgAutoRedirect').checked = s.autoRedirectWhatsApp !== false;
  }

  async function loadData() {
    const [leadsRes, cfgRes] = await Promise.all([
      adminFetch('/api/admin/leads'),
      adminFetch('/api/admin/config'),
    ]);
    const leadsData = await leadsRes.json();
    allLeads = leadsData.leads || [];
    visitsCount = leadsData.visits || 0;
    currentConfig = await cfgRes.json();

    renderStats();
    renderLeads();
    populateConfigForm(currentConfig);
  }

  function exportCsv() {
    const list = getFilteredLeads();
    if (!list.length) return;
    const headers = [
      'Data',
      'Status',
      'Tipo do Lead',
      'Qualificado',
      'Nome',
      'WhatsApp',
      'Segmento',
      'Faturamento',
      'Fechamento',
      'Trafego',
      'Socios',
      'ID da Campanha',
      'ID do Conjunto',
      'ID do Anuncio',
      'UTM Source',
      'UTM Term',
      'FBCLID / GCLID',
    ];
    const esc = (v) => `"${String(v || '').replace(/"/g, '""')}"`;
    const rows = list.map((l) => {
      const s = l.summary || {};
      const u = l.utm || {};
      return [
        l.createdAt,
        l.status,
        getLeadType(l),
        l.qualified ? 'Sim' : 'Não',
        s.name,
        s.phone,
        s.segment,
        s.revenue,
        s.closing,
        s.traffic,
        s.partners,
        u.campaign_id || u.utm_campaign,
        u.adset_id || u.utm_medium,
        u.ad_id || u.utm_content,
        u.utm_source,
        u.utm_term,
        u.fbclid || u.gclid,
      ]
        .map(esc)
        .join(',');
    });
    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `leads-sala-secreta-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b === btn));
      $('#panel-leads').hidden = target !== 'leads';
      $('#panel-settings').hidden = target !== 'settings';
    });
  });

  $('#searchInput').addEventListener('input', renderLeads);
  $('#statusFilter').addEventListener('change', renderLeads);
  $('#typeFilter').addEventListener('change', renderLeads);
  $('#refreshBtn').addEventListener('click', () => loadData().then(() => showToast('Lista atualizada.')));
  $('#exportBtn').addEventListener('click', exportCsv);

  $('#settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nextSettings = {
      ...(currentConfig?.settings || {}),
      brandName: $('#cfgBrand').value.trim(),
      whatsappNumber: $('#cfgWhatsapp').value.trim(),
      title: $('#cfgTitle').value.trim(),
      subtitle: $('#cfgSubtitle').value.trim(),
      startButton: $('#cfgStartBtn').value.trim(),
      finishButton: $('#cfgFinishBtn').value.trim(),
      heroImage: $('#cfgHeroImg').value.trim(),
      colorBg: $('#cfgBg').value,
      colorAccent: $('#cfgAccent').value,
      whatsappMessageTemplate: $('#cfgWaTemplate').value,
      pixelId: $('#cfgPixel').value.trim(),
      metaAccessToken: $('#cfgMetaToken').value.trim(),
      clarityId: $('#cfgClarity').value.trim(),
      googleSheetsWebhookUrl: $('#cfgSheetsUrl').value.trim(),
      syncPartialLeadsToSheets: $('#cfgSyncPartial').checked,
      webhookUrl: $('#cfgWebhook').value.trim(),
      privacyText: $('#cfgPrivacy').value,
      autoRedirectWhatsApp: $('#cfgAutoRedirect').checked,
    };

    const res = await adminFetch('/api/admin/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings: nextSettings }),
    });
    if (res.ok) {
      currentConfig = await res.json();
      showToast('Configurações salvas com sucesso!');
    }
  });

  function showSheetsFeedback(ok, message) {
    const el = $('#sheetsFeedback');
    el.hidden = false;
    el.className = `sheets-feedback ${ok ? 'ok' : 'err'}`;
    el.textContent = message;
  }

  $('#testSheetsBtn').addEventListener('click', async () => {
    const btn = $('#testSheetsBtn');
    const url = $('#cfgSheetsUrl').value.trim();
    btn.disabled = true;
    showSheetsFeedback(true, 'Testando conexão com o Google Apps Script...');
    try {
      const res = await adminFetch('/api/admin/sheets/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        showSheetsFeedback(
          true,
          `✓ ${data.message}${data.sheetName ? ` (Aba: ${data.sheetName})` : ''}`
        );
      } else {
        showSheetsFeedback(false, `✕ ${data.error || 'Não foi possível conectar.'}`);
      }
    } catch {
      showSheetsFeedback(false, '✕ Falha de rede ao testar conexão.');
    } finally {
      btn.disabled = false;
    }
  });

  $('#syncAllSheetsBtn').addEventListener('click', async () => {
    const btn = $('#syncAllSheetsBtn');
    btn.disabled = true;
    showSheetsFeedback(true, 'Sincronizando leads salvos com a aba Formulário...');
    try {
      const res = await adminFetch('/api/admin/sheets/sync-all', { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.ok) {
        showSheetsFeedback(
          true,
          `✓ Sincronização concluída: ${data.synced} enviado(s) | ${data.failed} erro(s).`
        );
        await loadData();
      } else {
        showSheetsFeedback(false, `✕ ${data.error || 'Erro ao sincronizar.'}`);
      }
    } catch {
      showSheetsFeedback(false, '✕ Falha de rede ao sincronizar.');
    } finally {
      btn.disabled = false;
    }
  });

  $('#togglePassBtn').addEventListener('click', () => {
    const input = $('#loginPass');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    $('#togglePassBtn').textContent = show ? 'Ocultar' : 'Mostrar';
  });

  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('#loginError');
    const btn = $('#loginSubmitBtn');
    const card = $('#loginForm');
    errEl.hidden = true;
    btn.disabled = true;
    btn.textContent = 'Verificando...';

    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: $('#loginUser').value.trim(),
          password: $('#loginPass').value,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        errEl.textContent = data.error || 'Usuário ou senha inválidos.';
        errEl.hidden = false;
        card.classList.remove('shake');
        void card.offsetWidth;
        card.classList.add('shake');
        $('#loginPass').focus();
        $('#loginPass').select();
        return;
      }

      $('#loginPass').value = '';
      showAdminPanel();
      await loadData();
    } catch {
      errEl.textContent = 'Falha de conexão. Tente novamente.';
      errEl.hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Entrar no painel';
    }
  });

  $('#logoutBtn').addEventListener('click', async () => {
    await fetch('/api/admin/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(
      () => {}
    );
    allLeads = [];
    currentConfig = null;
    $('#leadsList').innerHTML = '';
    $('#statsGrid').innerHTML = '';
    $('#loginUser').value = '';
    showLoginPopup(true);
  });

  async function boot() {
    try {
      const res = await fetch('/api/admin/auth/me', { credentials: 'same-origin' });
      const data = await res.json().catch(() => ({}));
      if (data.authenticated) {
        showAdminPanel();
        await loadData();
      } else {
        showLoginPopup(true);
      }
    } catch {
      showLoginPopup(true);
    }
  }

  boot();
})();
