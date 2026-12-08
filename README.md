# Fazendo Acontecer · Sala Secreta — Formulário Interativo

Formulário interativo em 7 etapas com captura de leads parciais, classificação automática por faturamento (**Tipo A, B, C e D**), integração com **Google Sheets** (aba `Formulário` via Apps Script independente), rastreamento **Meta Pixel / CAPI**, redirecionamento automático para WhatsApp e painel administrativo em `/admin`.

## Como rodar localmente

Requer apenas **Node.js 18+** (zero dependências externas):

```bash
npm start
```

- **Formulário:** `http://localhost:3050/sala-secreta`
- **Painel administrativo:** `http://localhost:3050/admin`

## Classificação de leads e eventos Meta

| Faixa de faturamento mensal | Tipo do Lead | Qualificado | Eventos enviados à Meta |
| --- | :---: | :---: | --- |
| `Acima de R$ 100 mil` | **A** | Sim | `PageView`, `Lead`, `Lead A` |
| `De R$ 50 mil a R$ 99 mil` | **B** | Sim | `PageView`, `Lead`, `Lead B` |
| `De R$ 35 mil a 49 mil` | **C** | Não | `PageView`, `Lead`, `Lead C` |
| `Menos de R$ 35 mil` | **D** | Não | `PageView`, `Lead`, `Lead D` |

> Leads que selecionam *"Corretagem de seguros, consórcios ou imóveis"* na Etapa 2 são marcados como **Fora do perfil / Tipo D** e encerrados sem disparar eventos de conversão à Meta.

## Parâmetros de URL (Meta Ads)

Configure nos anúncios:

```text
utm_source=meta&campaign_id={{campaign.id}}&adset_id={{adset.id}}&ad_id={{ad.id}}
```

## Integração com Google Sheets (aba `Formulário`)

O código está em [`apps-script/SalaSecretaSheets.gs`](apps-script/SalaSecretaSheets.gs) como projeto **Apps Script independente (standalone)**, sem modificar nenhum script existente na planilha:

1. Acesse `https://script.google.com` → **Novo projeto** e cole o código de `apps-script/SalaSecretaSheets.gs`.
2. Execute a função `testarConexaoECriarCabecalho` uma vez para autorizar e criar o cabeçalho na aba **`Formulário`**.
3. Clique em **Implantar → Nova implantação → App da Web** (*Executar como: Eu* | *Quem pode acessar: Qualquer pessoa*) e copie a URL `/exec`.
4. Cole a URL em `/admin` → **Configurações** (ou defina a variável de ambiente `GOOGLE_SHEETS_WEBHOOK_URL` em produção).

## Deploy em produção (Vercel, Render, Railway ou VPS)

O projeto funciona tanto em servidor Node tradicional (`npm start`) quanto na **Vercel** (`vercel.json` + `api/router.js`).

### Variáveis de ambiente recomendadas em produção

| Variável | Descrição |
| --- | --- |
| `GOOGLE_SHEETS_WEBHOOK_URL` | URL `/exec` do Apps Script da aba `Formulário` |
| `WHATSAPP_NUMBER` | Número destino com DDI + DDD (padrão: `558894425308`) |
| `META_PIXEL_ID` | ID do Pixel da Meta (padrão: `1049112404466926`) |
| `META_ACCESS_TOKEN` | Token CAPI da Meta *(opcional — deduplicado com o Pixel)* |
| `WEBHOOK_URL` | Webhook extra opcional (n8n, Make, Zapier, CRM) |
