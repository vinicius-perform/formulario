/**
 * Google Apps Script INDEPENDENTE (Standalone) — Formulário Sala Secreta (Fazendo Acontecer)
 *
 * COMO USAR SEM MODIFICAR O SCRIPT EXISTENTE DA PLANILHA:
 * 1. Acesse https://script.google.com e clique em "Novo projeto".
 * 2. Dê o nome "Integração Sala Secreta - Aba Formulário".
 * 3. Cole este código inteiro no arquivo Código.gs e salve.
 * 4. (Opcional) Selecione a função "testarConexaoECriarCabecalho" no topo e clique em "Executar"
 *    para autorizar o acesso à planilha e já criar o cabeçalho na aba "Formulário".
 * 5. Clique em "Implantar" > "Nova implantação":
 *    - Tipo: App da Web
 *    - Executar como: Eu (sua conta Google)
 *    - Quem pode acessar: Qualquer pessoa
 * 6. Copie a URL gerada (termina em /exec) e cole no painel /admin do formulário
 *    no campo "Google Sheets (URL do Apps Script Web App)".
 */

var SPREADSHEET_ID = "11Dzmw249zBSIx9KssZZC8Qn6qK9DNyelT5xRZKBF9Lw";
var TARGET_SHEET_NAME = "Formulário";
var TARGET_SHEET_GID = 1088166957;

var HEADERS_SALA_SECRETA = [
  "Data/Hora",
  "Status",
  "Tipo do Lead",
  "Qualificado",
  "Nome",
  "WhatsApp",
  "O que a empresa vende",
  "Faturamento Mensal",
  "Quem conduz e fecha vendas",
  "Investe em Tráfego Pago",
  "Participação dos Sócios",
  "ID da Campanha",
  "ID do Conjunto",
  "ID do Anúncio",
  "UTM Source",
  "FBCLID / GCLID",
  "ID / Token do Lead"
];

/**
 * Localiza exclusivamente a aba "Formulário" (primeiro pelo GID fixo, depois pelo nome).
 * Nunca toca na Página1 ou nas demais abas da planilha.
 */
function obterAbaFormulario_() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheets = ss.getSheets();

  // 1. Busca pelo GID exato (mesmo se a aba for renomeada no futuro)
  for (var i = 0; i < sheets.length; i++) {
    if (sheets[i].getSheetId() === TARGET_SHEET_GID) {
      return sheets[i];
    }
  }

  // 2. Busca pelo nome exato "Formulário"
  var byName = ss.getSheetByName(TARGET_SHEET_NAME);
  if (byName) return byName;

  // 3. Fallback: cria a aba se ainda não existir
  return ss.insertSheet(TARGET_SHEET_NAME);
}

/**
 * Garante que a linha 1 tenha os cabeçalhos formatados da aba Formulário.
 */
function garantirCabecalho_(sheet, forceUpdate) {
  var totalCols = HEADERS_SALA_SECRETA.length;
  if (sheet.getMaxColumns() < totalCols) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), totalCols - sheet.getMaxColumns());
  }

  var firstRowEmpty = sheet.getLastRow() === 0;
  if (!firstRowEmpty) {
    var col1Val = String(sheet.getRange(1, 1).getValue() || "").trim();
    if (!col1Val) firstRowEmpty = true;
  }

  if (firstRowEmpty || forceUpdate) {
    var headerRange = sheet.getRange(1, 1, 1, totalCols);
    headerRange.setValues([HEADERS_SALA_SECRETA]);
    headerRange
      .setFontWeight("bold")
      .setBackground("#0b1b3a")
      .setFontColor("#ffffff")
      .setHorizontalAlignment("left");
    sheet.setFrozenRows(1);
  }
}

/**
 * Traduz o status técnico para rótulo amigável em português.
 */
function formatarStatus_(status) {
  var s = String(status || "").toLowerCase();
  if (s === "completed" || s === "completo") return "Completo";
  if (s === "disqualified" || s === "fora_do_perfil" || s === "fora do perfil") {
    return "Fora do perfil";
  }
  return "Parcial";
}

/**
 * Classifica o lead em A, B, C ou D estritamente pelo faturamento (ou D se fora do perfil).
 *   Acima de R$ 100 mil      -> A
 *   De R$ 50 mil a R$ 99 mil -> B
 *   De R$ 35 mil a 49 mil    -> C
 *   Menos de R$ 35 mil       -> D
 */
function classificarTipoLead_(faturamento, statusLabel, tipoEnviado) {
  if (statusLabel === "Fora do perfil") return "D";
  var fat = String(faturamento || "").trim().toLowerCase();
  if (!fat) {
    return tipoEnviado ? String(tipoEnviado).trim().toUpperCase() : "-";
  }
  if (fat.indexOf("acima de r$ 100") !== -1 || fat.indexOf("acima de 100") !== -1 || fat.indexOf("300 mil") !== -1) {
    return "A";
  }
  if (fat.indexOf("50 mil") !== -1 && (fat.indexOf("99") !== -1 || fat.indexOf("100") !== -1)) {
    return "B";
  }
  if (fat.indexOf("35 mil") !== -1 && (fat.indexOf("49") !== -1 || fat.indexOf("50") !== -1)) {
    return "C";
  }
  if (fat.indexOf("menos de r$ 35") !== -1 || fat.indexOf("abaixo de") !== -1 || fat.indexOf("21 mil") !== -1) {
    return "D";
  }
  return "D";
}

/**
 * Formata data/hora no padrão brasileiro (Horário de Brasília).
 */
function formatarDataHora_(isoStr) {
  var dateObj = isoStr ? new Date(isoStr) : new Date();
  if (isNaN(dateObj.getTime())) dateObj = new Date();
  return Utilities.formatDate(dateObj, "America/Sao_Paulo", "dd/MM/yyyy HH:mm:ss");
}

/**
 * Procura se já existe uma linha para o mesmo lead (via Token/ID na coluna 17),
 * permitindo atualizar o lead parcial para Completo sem duplicar linhas.
 */
function encontrarLinhaPorToken_(sheet, token) {
  if (!token) return -1;
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return -1;

  var tokenCol = HEADERS_SALA_SECRETA.length; // Coluna Q (17)
  var values = sheet.getRange(2, tokenCol, lastRow - 1, 1).getValues();
  for (var i = values.length - 1; i >= 0; i--) {
    if (String(values[i][0] || "").trim() === token) {
      return i + 2;
    }
  }
  return -1;
}

/**
 * Recebe requisições POST do formulário Sala Secreta e grava/atualiza na aba "Formulário".
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    var jsonString = "{}";
    if (e && e.postData && e.postData.bytes) {
      jsonString = Utilities.newBlob(e.postData.bytes).getDataAsString("UTF-8");
    } else if (e && e.postData && e.postData.contents) {
      jsonString = e.postData.contents;
    }

    var payload = {};
    try {
      payload = JSON.parse(jsonString);
    } catch (errJson) {
      payload = (e && e.parameter) ? e.parameter : {};
    }

    var sheet = obterAbaFormulario_();
    garantirCabecalho_(sheet);

    // Endpoint simples de teste de conexão disparado pelo botão no /admin
    if (payload.action === "ping") {
      return ContentService.createTextOutput(
        JSON.stringify({
          ok: true,
          message: "Conexão ativa com a aba " + sheet.getName(),
          spreadsheetId: SPREADSHEET_ID,
          sheetName: sheet.getName(),
          sheetGid: sheet.getSheetId()
        })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    var lead = payload.lead || payload;
    var summary = lead.summary || {};
    var utm = lead.utm || {};

    var token = String(lead.token || lead.id || "").trim();
    var statusLabel = formatarStatus_(lead.status);

    var nome = String(summary.name || lead.name || "").trim();
    var whatsapp = String(summary.phone || lead.phone || "").trim();
    var segmento = String(summary.segment || lead.segment || "").trim();
    var faturamento = String(summary.revenue || lead.revenue || "").trim();
    var fechamento = String(summary.closing || lead.closing || "").trim();
    var trafego = String(summary.traffic || lead.traffic || "").trim();
    var socios = String(summary.partners || lead.partners || "").trim();
    var tipoLead = classificarTipoLead_(
      faturamento,
      statusLabel,
      summary.leadType || lead.leadType
    );

    // Apenas Leads A e B são marcados como Qualificado = Sim
    var qualifiedLabel =
      statusLabel === "Fora do perfil"
        ? "Não"
        : tipoLead === "A" || tipoLead === "B"
          ? "Sim"
          : tipoLead === "C" || tipoLead === "D"
            ? "Não"
            : "-";

    var campaignId = String(
      utm.campaign_id ||
        utm.meta_campanha ||
        utm.campanha ||
        utm.Campanha ||
        lead.campaign_id ||
        utm.utm_campaign ||
        ""
    ).trim();
    var adsetId = String(
      utm.adset_id ||
        utm.meta_conjunto ||
        utm.conjunto ||
        utm.Conjunto ||
        lead.adset_id ||
        utm.utm_medium ||
        ""
    ).trim();
    var adId = String(
      utm.ad_id ||
        utm.meta_anuncio ||
        utm.anuncio ||
        utm.Anuncio ||
        utm["Anúncio"] ||
        lead.ad_id ||
        utm.utm_content ||
        ""
    ).trim();

    var clickId = String(utm.fbclid || utm.gclid || utm.fbc || "").trim();

    var existingRow = encontrarLinhaPorToken_(sheet, token);
    var dataHora =
      existingRow !== -1
        ? String(sheet.getRange(existingRow, 1).getValue() || formatarDataHora_(lead.createdAt))
        : formatarDataHora_(lead.createdAt);

    var rowData = [
      dataHora,
      statusLabel,
      tipoLead,
      qualifiedLabel,
      nome,
      whatsapp,
      segmento,
      faturamento,
      fechamento,
      trafego,
      socios,
      campaignId,
      adsetId,
      adId,
      String(utm.utm_source || ""),
      clickId,
      token
    ];

    var targetRow;
    var operation;

    if (existingRow !== -1) {
      sheet.getRange(existingRow, 1, 1, rowData.length).setValues([rowData]);
      targetRow = existingRow;
      operation = "updated";
    } else {
      sheet.appendRow(rowData);
      targetRow = sheet.getLastRow();
      operation = "inserted";
    }

    return ContentService.createTextOutput(
      JSON.stringify({
        ok: true,
        operation: operation,
        row: targetRow,
        sheetName: sheet.getName()
      })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    return ContentService.createTextOutput(
      JSON.stringify({
        ok: false,
        error: error.toString()
      })
    ).setMimeType(ContentService.MimeType.JSON);
  } finally {
    try {
      lock.releaseLock();
    } catch (eLock) {}
  }
}

/**
 * Permite abrir a URL /exec no navegador para confirmar que o Web App está online.
 */
function doGet() {
  try {
    var sheet = obterAbaFormulario_();
    return ContentService.createTextOutput(
      JSON.stringify({
        ok: true,
        service: "Formulário Sala Secreta -> Google Sheets",
        spreadsheetId: SPREADSHEET_ID,
        sheetName: sheet.getName(),
        sheetGid: sheet.getSheetId()
      })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: error.toString() })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Execute esta função UMA VEZ no editor do Apps Script para autorizar permissões
 * e criar imediatamente o cabeçalho na aba "Formulário".
 */
function testarConexaoECriarCabecalho() {
  var sheet = obterAbaFormulario_();
  garantirCabecalho_(sheet, true);
  Logger.log("Conectado com sucesso à aba: " + sheet.getName() + " (GID: " + sheet.getSheetId() + ")");
}
