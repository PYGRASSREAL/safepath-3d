/**
 * SafePath 3D - Client-Side BYOK Configuration (localStorage only)
 * Zero API keys are ever shipped in the repository or sent to third-party host servers.
 * All room geometry & accessibility audits run strictly client-side in your browser.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'safepath_byok_v1';

  const PROVIDER_PRESETS = {
    local_demo: {
      label: '⚡ Zero-Key Local Engine (100% Private)',
      endpoint: '',
      model: 'local-ada-auditor-v1',
      requiresKey: false,
      help: 'Works offline with zero API key! Runs real .py3s CRC-32 checks, ADA barrier measurements, WebMCP tools, and Consent Gate locally in your browser.',
    },
    otari: {
      label: '🦊 Mozilla Otari Gateway',
      endpoint: 'https://api.otari.ai/api/v1',
      model: 'alibaba/qwen3.8-flash',
      requiresKey: true,
      help: 'Recommended for Open Agentic Web Challenge. Paste your Otari API key (stored strictly in browser localStorage; only text catalog slugs are ever sent).',
    },
    gemini: {
      label: '✨ Google Gemini (OpenAI-Compat)',
      endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai',
      model: 'gemini-2.5-flash',
      requiresKey: true,
      help: 'Connect directly from your browser using a Google AI Studio key. Home coordinates stay on-device.',
    },
    openrouter: {
      label: '🌐 OpenRouter',
      endpoint: 'https://openrouter.ai/api/v1',
      model: 'qwen/qwen-2.5-72b-instruct:free',
      requiresKey: true,
      help: 'Connect via OpenRouter using any model.',
    },
    ollama: {
      label: '💻 Ollama (Localhost)',
      endpoint: 'http://localhost:11434/v1',
      model: 'qwen2.5:7b',
      requiresKey: false,
      help: 'Run 100% offline with local Ollama (CORS enabled on port 11434).',
    },
  };

  function getConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && PROVIDER_PRESETS[parsed.provider]) {
          return {
            provider: parsed.provider,
            endpoint: parsed.endpoint || PROVIDER_PRESETS[parsed.provider].endpoint,
            model: parsed.model || PROVIDER_PRESETS[parsed.provider].model,
            apiKey: parsed.apiKey || '',
          };
        }
      }
    } catch (_) {}
    return {
      provider: 'local_demo',
      endpoint: '',
      model: PROVIDER_PRESETS.local_demo.model,
      apiKey: '',
    };
  }

  function saveConfig(cfg) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    updateBadgeUI();
  }

  function clearConfig() {
    localStorage.removeItem(STORAGE_KEY);
    updateBadgeUI();
  }

  function updateBadgeUI() {
    const cfg = getConfig();
    const badge = document.getElementById('byok-status-badge');
    const pill = document.getElementById('btn-open-byok');
    if (!badge) return;
    if (cfg.provider === 'local_demo' || (PROVIDER_PRESETS[cfg.provider].requiresKey && !cfg.apiKey)) {
      badge.textContent = '🔒 Zero-Key Private';
      if (pill) pill.classList.remove('is-byok-live');
    } else if (cfg.provider === 'otari') {
      badge.textContent = `🦊 Otari: ${cfg.model}`;
      if (pill) pill.classList.add('is-byok-live');
    } else {
      badge.textContent = `🔑 ${cfg.provider.toUpperCase()}: ${cfg.model}`;
      if (pill) pill.classList.add('is-byok-live');
    }
  }

  function initUI() {
    const modal = document.getElementById('byok-modal');
    const openBtn = document.getElementById('btn-open-byok');
    const closeBtn = document.getElementById('btn-byok-close');
    const providerSel = document.getElementById('byok-provider');
    const endpointInp = document.getElementById('byok-endpoint');
    const modelInp = document.getElementById('byok-model');
    const keyInp = document.getElementById('byok-api-key');
    const helpEl = document.getElementById('byok-help-text');
    const saveBtn = document.getElementById('btn-byok-save');
    const clearBtn = document.getElementById('btn-byok-clear');

    if (!modal || !providerSel) return;

    const syncForm = (cfg) => {
      providerSel.value = cfg.provider;
      const preset = PROVIDER_PRESETS[cfg.provider];
      endpointInp.value = cfg.endpoint ?? preset.endpoint;
      modelInp.value = cfg.model ?? preset.model;
      keyInp.value = cfg.apiKey || '';
      helpEl.textContent = preset.help;
      const disableEndpoint = cfg.provider === 'local_demo';
      endpointInp.disabled = disableEndpoint;
      keyInp.disabled = disableEndpoint;
    };

    providerSel.addEventListener('change', () => {
      const p = providerSel.value;
      const preset = PROVIDER_PRESETS[p];
      const existing = getConfig();
      syncForm({
        provider: p,
        endpoint: preset.endpoint,
        model: preset.model,
        apiKey: existing.apiKey,
      });
    });

    if (openBtn) {
      openBtn.addEventListener('click', () => {
        syncForm(getConfig());
        modal.classList.add('is-open');
      });
    }
    if (closeBtn) {
      closeBtn.addEventListener('click', () => modal.classList.remove('is-open'));
    }
    if (saveBtn) {
      saveBtn.addEventListener('click', () => {
        saveConfig({
          provider: providerSel.value,
          endpoint: endpointInp.value.trim(),
          model: modelInp.value.trim(),
          apiKey: keyInp.value.trim(),
        });
        modal.classList.remove('is-open');
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        clearConfig();
        syncForm(getConfig());
      });
    }

    updateBadgeUI();
  }

  global.ByokSettings = {
    PROVIDER_PRESETS,
    getConfig,
    saveConfig,
    clearConfig,
    initUI,
    updateBadgeUI,
  };
})(window);
