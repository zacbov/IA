import { normalizeWorkerUrl, type WorkerConfig } from './workerClient';
import type { GeminiModelEntry } from './modelCatalog';

/**
 * Generates a self-contained single-file HTML workbench pre-pointed at the user's Cloudflare Worker,
 * using GET /models and POST /proxy/* with X-App-Secret authentication.
 */
export function buildStandaloneHtmlExport(
  config: WorkerConfig,
  models: GeminiModelEntry[]
): string {
  const safeWorkerUrl = normalizeWorkerUrl(config.baseUrl);
  const freeModels = models.filter((m) => m.freeTier !== 'paid');
  const serializedModels = JSON.stringify(
    freeModels.map((m) => ({
      id: m.id,
      name: m.name,
      provider: m.provider,
      proxyRoute: m.proxyRoute,
      primaryInterface: m.primaryInterface,
      endpointKind: m.endpointKind,
      freeQuotaNote: m.freeQuotaNote,
      defaultPrompt: m.defaultPrompt,
    }))
  );

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Routeur IA Lab — Page HTML autonome</title>
  <style>
    :root { --bg:#f8fafc; --surface:#ffffff; --border:#e2e8f0; --text:#0f172a; --muted:#64748b; --accent:#2563eb; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--text); }
    header { display:flex; align-items:center; justify-content:space-between; gap:16px; padding:14px 24px; background:var(--surface); border-bottom:1px solid var(--border); flex-wrap:wrap; }
    .layout { display:grid; grid-template-columns:290px 1fr; min-height:calc(100vh - 61px); }
    aside { background:var(--surface); border-right:1px solid var(--border); padding:16px; overflow:auto; max-height:calc(100vh - 61px); }
    main { padding:24px; max-width:980px; }
    button { cursor:pointer; border-radius:8px; border:1px solid var(--border); background:var(--surface); padding:8px 12px; font-weight:500; }
    button.primary { background:var(--accent); color:#fff; border-color:var(--accent); }
    .model-btn { width:100%; text-align:left; margin-bottom:6px; display:block; }
    .model-btn.active { border-color:var(--accent); background:#eff6ff; }
    input, textarea, select { width:100%; padding:10px 12px; border:1px solid var(--border); border-radius:8px; font:inherit; }
    pre { background:#0f172a; color:#f8fafc; padding:14px; border-radius:8px; overflow:auto; font-size:13px; white-space:pre-wrap; word-break:break-word; }
    .row { display:flex; gap:10px; margin-bottom:12px; flex-wrap:wrap; }
    .muted { color:var(--muted); font-size:12px; }
    @media (max-width:860px) { .layout { grid-template-columns:1fr; } aside { border-right:none; border-bottom:1px solid var(--border); max-height:none; } }
  </style>
</head>
<body>
  <header>
    <strong>Routeur IA Lab (Autonome)</strong>
    <div style="display:flex;gap:8px;align-items:center;flex:1;max-width:720px;min-width:260px;">
      <input id="workerUrl" value="${safeWorkerUrl.replace(/"/g, '&quot;')}" aria-label="URL du worker" />
      <input id="appSecret" type="password" placeholder="Mot de passe du worker (X-App-Secret)" aria-label="Mot de passe du worker" />
      <button id="syncBtn" class="primary" style="white-space:nowrap;">Envoyer et connecter</button>
    </div>
  </header>
  <div class="layout">
    <aside>
      <div class="muted" style="margin-bottom:10px;">Modèles disponibles (/models)</div>
      <div id="modelList"></div>
    </aside>
    <main>
      <h2 id="modelTitle" style="margin-top:0;"></h2>
      <p id="modelMeta" class="muted"></p>
      <div class="row">
        <textarea id="promptInput" rows="4" placeholder="Saisissez votre prompt..."></textarea>
      </div>
      <div class="row">
        <button id="runBtn" class="primary">Exécuter le test</button>
      </div>
      <div id="mediaOut" style="margin-bottom:12px;"></div>
      <pre id="rawOut">Prêt.</pre>
    </main>
  </div>
  <script>
    let MODELS = ${serializedModels};
    let selected = MODELS[0];
    const listEl = document.getElementById('modelList');
    const titleEl = document.getElementById('modelTitle');
    const metaEl = document.getElementById('modelMeta');
    const promptEl = document.getElementById('promptInput');
    const outEl = document.getElementById('rawOut');
    const mediaEl = document.getElementById('mediaOut');

    try {
      const saved = JSON.parse(localStorage.getItem('routeur-ia-keys') || '{}');
      if (saved.proxy_url) document.getElementById('workerUrl').value = saved.proxy_url;
      if (saved.proxy_secret) document.getElementById('appSecret').value = saved.proxy_secret;
    } catch {}

    function saveLocal() {
      try {
        localStorage.setItem('routeur-ia-keys', JSON.stringify({
          proxy_url: document.getElementById('workerUrl').value.trim(),
          proxy_secret: document.getElementById('appSecret').value
        }));
      } catch {}
    }

    function renderList() {
      listEl.innerHTML = '';
      MODELS.forEach((m) => {
        const b = document.createElement('button');
        b.className = 'model-btn' + (selected && selected.id === m.id ? ' active' : '');
        b.innerHTML = '<div>' + m.name + '</div><div class="muted">' + m.provider + ' · ' + m.proxyRoute + '</div>';
        b.onclick = () => selectModel(m);
        listEl.appendChild(b);
      });
    }

    function selectModel(m) {
      selected = m;
      titleEl.textContent = m.name + ' (' + m.id + ')';
      metaEl.textContent = m.provider + ' · ' + m.proxyRoute + ' · ' + m.primaryInterface;
      promptEl.value = m.defaultPrompt || '';
      renderList();
    }

    function headers() {
      const h = { 'Content-Type': 'application/json' };
      const s = document.getElementById('appSecret').value.trim();
      if (s) h['X-App-Secret'] = s;
      return h;
    }

    document.getElementById('syncBtn').onclick = async () => {
      saveLocal();
      const base = document.getElementById('workerUrl').value.replace(/\\/+$/, '');
      outEl.textContent = 'Synchronisation GET /models?refresh=1...';
      try {
        const res = await fetch(base + '/models?refresh=1', { headers: { 'X-App-Secret': document.getElementById('appSecret').value.trim() } });
        const json = await res.json();
        outEl.textContent = JSON.stringify(json, null, 2);
      } catch (e) {
        outEl.textContent = String(e);
      }
    };

    document.getElementById('runBtn').onclick = async () => {
      saveLocal();
      const base = document.getElementById('workerUrl').value.replace(/\\/+$/, '');
      const prompt = promptEl.value.trim();
      if (!selected || !prompt) return;
      mediaEl.innerHTML = '';
      outEl.textContent = 'Appel vers ' + selected.proxyRoute + '...';
      const apiId = selected.id.replace(/-(video-analysis|video|3d|voice)$/, '');
      let path = selected.proxyRoute || '/proxy/gemini-text';
      let body = {};

      if (selected.endpointKind === 'openai-chat') {
        body = { model: apiId, messages: [{ role: 'user', content: prompt }], stream: false };
      } else if (selected.endpointKind === 'claude') {
        path = '/proxy/claude';
        body = { model: apiId === 'claude-auto' ? 'auto' : apiId, max_tokens: 1024, messages: [{ role: 'user', content: prompt }] };
      } else if (selected.endpointKind === 'gemini-image') {
        path = '/proxy/gemini-image';
        body = { __model: apiId, contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } };
      } else if (selected.endpointKind === 'fal-image') {
        path = '/proxy/fal';
        body = { __model: apiId, prompt: prompt };
      } else if (selected.endpointKind === 'flux-image') {
        path = '/proxy/flux-submit';
        body = { prompt: prompt };
      } else if (selected.endpointKind === 'tripo-3d') {
        path = '/proxy/tripo-submit';
        body = { type: 'text_to_model', prompt: prompt };
      } else if (selected.endpointKind === 'musicgen') {
        path = '/proxy/musicgen';
        body = { inputs: prompt };
      } else if (selected.endpointKind === 'hume-tts') {
        path = '/proxy/hume-tts';
        body = { utterances: [{ text: prompt }] };
      } else if (selected.endpointKind === 'gemini-tts') {
        path = '/proxy/gemini-text';
        body = { __model: apiId, contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } } } };
      } else {
        path = '/proxy/gemini-text';
        body = { __model: apiId, contents: [{ role: 'user', parts: [{ text: prompt }] }] };
      }

      try {
        const res = await fetch(base + path, { method: 'POST', headers: headers(), body: JSON.stringify(body) });
        const ct = (res.headers.get('Content-Type') || '').toLowerCase();
        if (ct.startsWith('audio/') || ct.startsWith('image/')) {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          if (ct.startsWith('image/')) {
            const img = document.createElement('img');
            img.src = url; img.style.maxWidth = '100%'; img.style.borderRadius = '8px';
            mediaEl.appendChild(img);
          } else {
            const aud = document.createElement('audio');
            aud.controls = true; aud.src = url;
            mediaEl.appendChild(aud);
          }
          outEl.textContent = 'Binaire reçu (' + ct + ')';
          return;
        }
        const data = await res.json();
        outEl.textContent = JSON.stringify(data, null, 2);
        const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
        parts.forEach((p) => {
          if (p.inlineData && p.inlineData.data) {
            const mime = p.inlineData.mimeType || 'application/octet-stream';
            const src = 'data:' + mime + ';base64,' + p.inlineData.data;
            if (mime.startsWith('image/')) {
              const img = document.createElement('img');
              img.src = src; img.style.maxWidth = '100%'; img.style.borderRadius = '8px';
              mediaEl.appendChild(img);
            } else if (mime.startsWith('audio/')) {
              const aud = document.createElement('audio');
              aud.controls = true; aud.src = src;
              mediaEl.appendChild(aud);
            }
          }
        });
      } catch (e) {
        outEl.textContent = String(e);
      }
    };

    selectModel(MODELS[0]);
  </script>
</body>
</html>`;
}
