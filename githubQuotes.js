(() => {
  // src/githubQuotes.ts
  var DEVICE_CATEGORY_LABELS = {
    celulares: { label: "Celulares", icon: "\u{1F4F1}" },
    notebooks: { label: "Notebooks", icon: "\u{1F4BB}" },
    consolas_ps: { label: "Consolas PlayStation", icon: "\u{1F3AE}" },
    mandos: { label: "Mandos y joysticks", icon: "\u{1F579}\uFE0F" },
    otros: { label: "Otros dispositivos", icon: "\u{1F527}" }
  };
  var QUOTE_STATUS_LIST = [
    {
      key: "pendiente",
      label: "Presupuesto pendiente",
      shortLabel: "Pendiente",
      icon: "\u23F3",
      cssClass: "st-pendiente",
      stepIndex: 0,
      clientExplanation: "Revis\xE1 el diagn\xF3stico, el trabajo propuesto y el importe total. Pod\xE9s aceptar o rechazar este presupuesto desde esta misma p\xE1gina."
    },
    {
      key: "aceptado",
      label: "Presupuesto aceptado",
      shortLabel: "Aceptado",
      icon: "\u2713",
      cssClass: "st-aceptado",
      stepIndex: 1,
      clientExplanation: "Tu confirmaci\xF3n qued\xF3 registrada correctamente. Ya pod\xE9s acercar o coordinar la entrega de tu equipo al laboratorio t\xE9cnico de NISSA."
    },
    {
      key: "equipo_recibido",
      label: "Equipo recibido",
      shortLabel: "Recibido",
      icon: "\u{1F4E5}",
      cssClass: "st-equipo_recibido",
      stepIndex: 2,
      clientExplanation: "Recibimos tu dispositivo en nuestro laboratorio t\xE9cnico y registramos su ingreso."
    },
    {
      key: "en_diagnostico",
      label: "En diagn\xF3stico",
      shortLabel: "En diagn\xF3stico",
      icon: "\u{1F50D}",
      cssClass: "st-en_diagnostico",
      stepIndex: 3,
      clientExplanation: "Nuestro equipo t\xE9cnico est\xE1 evaluando y verificando el estado general y la falla del dispositivo."
    },
    {
      key: "esperando_autorizacion",
      label: "Esperando autorizaci\xF3n",
      shortLabel: "Esp. autorizaci\xF3n",
      icon: "\u{1F4DD}",
      cssClass: "st-esperando_autorizacion",
      stepIndex: 4,
      clientExplanation: "Necesitamos tu confirmaci\xF3n adicional antes de avanzar. Revis\xE1 las observaciones o escribinos por WhatsApp."
    },
    {
      key: "esperando_repuesto",
      label: "Esperando repuesto",
      shortLabel: "Esp. repuesto",
      icon: "\u{1F4E6}",
      cssClass: "st-esperando_repuesto",
      stepIndex: 5,
      clientExplanation: "Estamos aguardando la llegada o validaci\xF3n del repuesto espec\xEDfico requerido para tu equipo."
    },
    {
      key: "en_reparacion",
      label: "En reparaci\xF3n",
      shortLabel: "En reparaci\xF3n",
      icon: "\u{1F527}",
      cssClass: "st-en_reparacion",
      stepIndex: 6,
      clientExplanation: "Tu dispositivo se encuentra actualmente en mesa de trabajo realizando la reparaci\xF3n presupuestada."
    },
    {
      key: "en_pruebas",
      label: "En pruebas y control de calidad",
      shortLabel: "En pruebas",
      icon: "\u{1F9EA}",
      cssClass: "st-en_pruebas",
      stepIndex: 7,
      clientExplanation: "La intervenci\xF3n principal finaliz\xF3. Estamos realizando pruebas funcionales y control de calidad antes de cerrar la orden."
    },
    {
      key: "reparacion_finalizada",
      label: "Reparaci\xF3n finalizada",
      shortLabel: "Finalizada",
      icon: "\u{1F6E0}\uFE0F",
      cssClass: "st-reparacion_finalizada",
      stepIndex: 8,
      clientExplanation: "La reparaci\xF3n concluy\xF3 satisfactoriamente. Estamos preparando tu equipo para la entrega."
    },
    {
      key: "listo",
      label: "Listo para retirar",
      shortLabel: "Listo p/ retirar",
      icon: "\u2705",
      cssClass: "st-listo",
      stepIndex: 9,
      clientExplanation: "\xA1Tu equipo ya est\xE1 terminado y listo para retirar! Escribinos por WhatsApp para coordinar el horario."
    },
    {
      key: "entregado",
      label: "Entregado",
      shortLabel: "Entregado",
      icon: "\u{1F91D}",
      cssClass: "st-entregado",
      stepIndex: 10,
      clientExplanation: "\xA1Gracias por confiar en NISSA! Este servicio ya fue entregado y cuenta con la garant\xEDa detallada en tu presupuesto."
    },
    {
      key: "cancelado",
      label: "Cancelado",
      shortLabel: "Cancelado",
      icon: "\u2715",
      cssClass: "st-cancelado",
      stepIndex: -1,
      clientExplanation: "Esta orden fue cancelada. Si necesit\xE1s asistencia o un nuevo presupuesto, escribinos por WhatsApp."
    }
  ];
  function getStatusMeta(status) {
    if (status === "en_revision") {
      return QUOTE_STATUS_LIST.find((s) => s.key === "en_diagnostico") || QUOTE_STATUS_LIST[3];
    }
    if (status === "rechazado") {
      return {
        key: "rechazado",
        label: "Presupuesto rechazado",
        shortLabel: "Rechazado",
        icon: "\u2715",
        cssClass: "st-rechazado",
        stepIndex: -1,
        clientExplanation: "Indicaste el rechazo de este presupuesto. Si cambi\xE1s de opini\xF3n o quer\xE9s consultarnos otra alternativa, escribinos por WhatsApp."
      };
    }
    return QUOTE_STATUS_LIST.find((s) => s.key === status) || QUOTE_STATUS_LIST[0];
  }
  var INSPECTION_STATUS_OPTIONS = [
    { value: "funciona", label: "Funciona correctamente", shortLabel: "Funciona" },
    { value: "no_funciona", label: "No funciona", shortLabel: "No funciona" },
    { value: "con_fallas", label: "Presenta fallas", shortLabel: "Con fallas" },
    { value: "no_probado", label: "No probado", shortLabel: "No probado" },
    { value: "no_corresponde", label: "No corresponde", shortLabel: "N/C" }
  ];
  var INSPECTION_PRESETS = {
    celulares: [
      "Pantalla y t\xE1ctil",
      "C\xE1maras frontal y trasera",
      "Micr\xF3fono",
      "Parlantes",
      "Auricular",
      "Botones",
      "Conector de carga",
      "Bater\xEDa",
      "Wi-Fi",
      "Bluetooth",
      "Se\xF1al",
      "Sensores",
      "Face ID o huella",
      "Estado f\xEDsico"
    ],
    consolas_ps: [
      "Encendido",
      "HDMI",
      "USB",
      "Wi-Fi",
      "Bluetooth",
      "Lector",
      "Ventilaci\xF3n",
      "Temperatura",
      "Almacenamiento",
      "Estado f\xEDsico"
    ],
    mandos: [
      "Joysticks y drift",
      "Gatillos L2/R2",
      "Botones",
      "Cruceta",
      "Vibraci\xF3n",
      "Bluetooth",
      "Conector de carga",
      "Bater\xEDa",
      "Touchpad (cuando corresponda)"
    ],
    notebooks: [
      "Pantalla",
      "Teclado",
      "Touchpad",
      "Bater\xEDa",
      "Cargador",
      "Puertos USB",
      "HDMI",
      "Wi-Fi",
      "Bluetooth",
      "C\xE1mara",
      "Micr\xF3fono",
      "Parlantes",
      "Temperatura",
      "Estado f\xEDsico"
    ],
    otros: [
      "Encendido",
      "Alimentaci\xF3n / Carga",
      "Conectividad",
      "Audio / Video",
      "Botones / Controles",
      "Estado f\xEDsico"
    ]
  };
  var DEFAULT_GITHUB_QUOTES_CONFIG = {
    owner: "nissa-21",
    repo: "store",
    branch: "main"
  };
  var QUOTES_FOLDER_PATH = "presupuestos";
  var VALID_ID_REGEX = /^[a-zA-Z0-9_\-]+$/;
  function clampStr(val, maxLen) {
    return String(val ?? "").trim().slice(0, maxLen);
  }
  function makeEventId() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }
  function sanitizeAccessKey(rawKey) {
    let k = String(rawKey ?? "").trim();
    k = k.replace(/^["'`]|["'`]$/g, "").trim();
    k = k.replace(/^(token|Bearer)\s+/i, "").trim();
    return k;
  }
  function cleanRepoOwner(raw) {
    let o = String(raw ?? "").trim();
    o = o.replace(/^(https?:\/\/)?github\.com\/?/i, "");
    o = o.replace(/\.github\.io.*$/i, "");
    if (o.includes("/")) o = o.split("/")[0];
    return o || DEFAULT_GITHUB_QUOTES_CONFIG.owner;
  }
  function cleanRepoName(raw) {
    let r = String(raw ?? "").trim();
    r = r.replace(/^(https?:\/\/)?(github\.com|[\w-]+\.github\.io)\/?/i, "");
    r = r.replace(/\/+$/, "");
    if (r.includes("/")) r = r.split("/").pop() || "";
    return r || DEFAULT_GITHUB_QUOTES_CONFIG.repo;
  }
  function resolveQuotesRepoConfig(override) {
    let owner = DEFAULT_GITHUB_QUOTES_CONFIG.owner;
    let repo = DEFAULT_GITHUB_QUOTES_CONFIG.repo;
    let branch = DEFAULT_GITHUB_QUOTES_CONFIG.branch;
    let token = "";
    if (typeof window !== "undefined") {
      const winCfg = window.NISSA_SITE_CONFIG?.quotesRepo;
      if (winCfg?.owner) owner = cleanRepoOwner(winCfg.owner);
      if (winCfg?.repo) repo = cleanRepoName(winCfg.repo);
      if (winCfg?.branch) branch = String(winCfg.branch).trim() || branch;
      if (!winCfg?.owner && !winCfg?.repo) {
        try {
          const host = window.location.hostname || "";
          if (host.endsWith(".github.io")) {
            const ghUser = host.split(".")[0];
            if (ghUser) owner = cleanRepoOwner(ghUser);
            const firstSeg = (window.location.pathname || "/").split("/").filter(Boolean)[0];
            if (firstSeg && !["admin.html", "presupuesto.html", "index.html", "404.html", "terminos.html", "terminos-y-condiciones"].includes(
              firstSeg
            )) {
              repo = cleanRepoName(firstSeg);
            }
          }
        } catch {
        }
      }
    }
    if (override?.owner) owner = cleanRepoOwner(override.owner);
    if (override?.repo) repo = cleanRepoName(override.repo);
    if (override?.branch) branch = String(override.branch).trim() || branch;
    if (override?.token) token = sanitizeAccessKey(override.token);
    return { owner, repo, branch, token };
  }
  function parseFlexiblePrice(raw) {
    if (typeof raw === "number") {
      return Number.isFinite(raw) && raw >= 0 ? raw : NaN;
    }
    let s = String(raw ?? "").trim().replace(/\$/g, "").replace(/ars|usd/gi, "").replace(/\s+/g, "");
    if (!s) return NaN;
    if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) {
      s = s.replace(/\./g, "").replace(",", ".");
    } else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) {
      s = s.replace(/,/g, "");
    } else if (/^\d+,\d{1,2}$/.test(s)) {
      s = s.replace(",", ".");
    } else if (/^\d+\.\d{3}$/.test(s)) {
      s = s.replace(/\./g, "");
    } else {
      s = s.replace(/,/g, "");
    }
    const num = Number(s);
    return Number.isFinite(num) && num >= 0 ? num : NaN;
  }
  function normalizeDeviceCategory(val) {
    const s = String(val ?? "").trim();
    if (s === "celulares" || s === "notebooks" || s === "consolas_ps" || s === "mandos" || s === "otros") {
      return s;
    }
    return "celulares";
  }
  function generateQuoteId() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    let id = "";
    const bytes = new Uint8Array(7);
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    for (let i = 0; i < bytes.length; i++) {
      id += chars[bytes[i] % chars.length];
    }
    return id;
  }
  function generateQuoteNumber() {
    const d = /* @__PURE__ */ new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    const rnd = String(Math.floor(1e3 + Math.random() * 9e3));
    return `PRES-${y}${m}${day}-${rnd}`;
  }
  function utf8ToBase64(str) {
    if (typeof TextEncoder !== "undefined") {
      const bytes = new TextEncoder().encode(str);
      let binary = "";
      const chunk = 8192;
      for (let i = 0; i < bytes.byteLength; i += chunk) {
        const sub = bytes.subarray(i, Math.min(i + chunk, bytes.byteLength));
        binary += String.fromCharCode(...Array.from(sub));
      }
      if (typeof btoa === "function") {
        return btoa(binary);
      }
      return Buffer.from(bytes).toString("base64");
    }
    return Buffer.from(str, "utf-8").toString("base64");
  }
  function base64ToUtf8(b64) {
    const clean = String(b64 || "").replace(/\s+/g, "");
    if (!clean) return "";
    if (typeof atob === "function" && typeof TextDecoder !== "undefined") {
      const binary = atob(clean);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new TextDecoder().decode(bytes);
    }
    return Buffer.from(clean, "base64").toString("utf-8");
  }
  async function githubRequest(url, options = {}) {
    const method = (options.method || "GET").toUpperCase();
    const cleanToken = sanitizeAccessKey(options.token);
    const body = options.body;
    const isLocalServer = typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" || window.location.hostname.endsWith(".run.app"));
    if (isLocalServer) {
      try {
        const proxyRes = await fetch("/api/github-proxy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url,
            method,
            headers: {
              ...cleanToken ? { Authorization: `Bearer ${cleanToken}` } : {},
              Accept: "application/vnd.github+json",
              "X-GitHub-Api-Version": "2022-11-28"
            },
            body
          })
        });
        if (proxyRes.ok) {
          const resJson = await proxyRes.json();
          return resJson;
        }
      } catch {
      }
    }
    const headers = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "NISSA-Quotes-Client"
    };
    if (cleanToken) {
      headers["Authorization"] = `Bearer ${cleanToken}`;
    }
    const init = { method, headers, cache: "no-store" };
    if (body && (method === "POST" || method === "PUT" || method === "PATCH" || method === "DELETE")) {
      headers["Content-Type"] = "application/json";
      init.body = typeof body === "string" ? body : JSON.stringify(body);
    }
    const res = await fetch(url, init);
    const data = await res.json().catch(() => ({}));
    return {
      ok: res.ok,
      status: res.status,
      statusText: res.statusText,
      data
    };
  }
  function getQuoteFilePath(quoteId) {
    return `${QUOTES_FOLDER_PATH}/${quoteId}.json`;
  }
  function normalizeRecord(raw, fallbackId = "") {
    const firstName = clampStr(raw.clientFirstName, 60);
    const lastName = clampStr(raw.clientLastName, 60);
    const fullName = clampStr(raw.clientName, 120) || [firstName, lastName].filter(Boolean).join(" ");
    const cat = normalizeDeviceCategory(raw.deviceCategory);
    return {
      id: clampStr(raw.id, 64) || fallbackId,
      quoteNumber: clampStr(raw.quoteNumber, 40) || `PRES-${fallbackId}`,
      deviceCategory: cat,
      deviceBrand: clampStr(raw.deviceBrand, 60),
      deviceModel: clampStr(raw.deviceModel, 120),
      deviceSerialOrImei: clampStr(raw.deviceSerialOrImei, 80),
      deviceReceptionState: clampStr(raw.deviceReceptionState, 400),
      clientFirstName: firstName,
      clientLastName: lastName,
      clientName: fullName,
      clientDni: clampStr(raw.clientDni, 30),
      clientPhone: clampStr(raw.clientPhone, 40),
      clientWhatsapp: clampStr(raw.clientWhatsapp || raw.clientPhone, 40),
      clientEmail: clampStr(raw.clientEmail, 120),
      clientAddress: clampStr(raw.clientAddress, 200),
      repairTitle: clampStr(raw.repairTitle, 180),
      diagnosis: clampStr(raw.diagnosis, 1200),
      workToPerform: clampStr(raw.workToPerform, 1200),
      estimatedPrice: Number(raw.estimatedPrice) || 0,
      currency: raw.currency === "USD" ? "USD" : "ARS",
      warrantyText: clampStr(raw.warrantyText, 200),
      estimatedTime: clampStr(raw.estimatedTime, 80),
      notesForClient: clampStr(raw.notesForClient, 1e3),
      requireDeviceAccess: raw.requireDeviceAccess !== false,
      status: clampStr(raw.status, 40) || "pendiente",
      clientResponse: raw.clientResponse === "accepted" || raw.clientResponse === "rejected" ? raw.clientResponse : "pending",
      rejectionReason: clampStr(raw.rejectionReason, 500),
      statusHistory: Array.isArray(raw.statusHistory) ? raw.statusHistory : [],
      clientSubmission: raw.clientSubmission ?? null,
      privateNotes: typeof raw.privateNotes === "string" ? raw.privateNotes : "",
      customComponents: Array.isArray(raw.customComponents) ? raw.customComponents : [],
      hiddenDefaultComponents: Array.isArray(raw.hiddenDefaultComponents) ? raw.hiddenDefaultComponents : [],
      inspectionEntry: raw.inspectionEntry ?? null,
      inspectionDelivery: raw.inspectionDelivery ?? null,
      interventionHistory: Array.isArray(raw.interventionHistory) ? raw.interventionHistory : [],
      createdAt: clampStr(raw.createdAt, 64) || (/* @__PURE__ */ new Date()).toISOString(),
      updatedAt: clampStr(raw.updatedAt, 64) || (/* @__PURE__ */ new Date()).toISOString(),
      acceptedAt: raw.acceptedAt ? clampStr(raw.acceptedAt, 64) : void 0,
      rejectedAt: raw.rejectedAt ? clampStr(raw.rejectedAt, 64) : void 0
    };
  }
  function sanitizeQuoteForClient(record) {
    return {
      id: record.id,
      quoteNumber: record.quoteNumber,
      deviceCategory: record.deviceCategory,
      deviceBrand: record.deviceBrand,
      deviceModel: record.deviceModel,
      deviceSerialOrImei: record.deviceSerialOrImei || "",
      deviceReceptionState: record.deviceReceptionState || "",
      clientFirstName: record.clientFirstName || "",
      clientLastName: record.clientLastName || "",
      clientName: record.clientName || "",
      clientDni: record.clientDni || "",
      clientPhone: record.clientPhone || "",
      clientWhatsapp: record.clientWhatsapp || "",
      clientEmail: record.clientEmail || "",
      clientAddress: record.clientAddress || "",
      repairTitle: record.repairTitle,
      diagnosis: record.diagnosis,
      workToPerform: record.workToPerform || "",
      estimatedPrice: record.estimatedPrice,
      currency: record.currency,
      warrantyText: record.warrantyText,
      estimatedTime: record.estimatedTime,
      notesForClient: record.notesForClient,
      requireDeviceAccess: record.requireDeviceAccess !== false,
      status: record.status,
      clientResponse: record.clientResponse,
      rejectionReason: record.rejectionReason,
      statusHistory: Array.isArray(record.statusHistory) ? record.statusHistory : [],
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      acceptedAt: record.acceptedAt,
      rejectedAt: record.rejectedAt,
      hasAcceptedSubmission: Boolean(record.clientSubmission),
      acceptedCustomerName: record.clientSubmission?.customerName || record.clientName || ""
    };
  }
  async function fetchQuoteFileRaw(quoteId, cfg) {
    if (!quoteId || !VALID_ID_REGEX.test(quoteId)) return null;
    const path = getQuoteFilePath(quoteId);
    const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${path}?ref=${encodeURIComponent(
      cfg.branch
    )}&t=${Date.now()}`;
    const res = await githubRequest(url, { token: cfg.token });
    if (res.status === 404) {
      return null;
    }
    if (!res.ok) {
      const err = new Error(String(res.data?.message || res.statusText || "Error consultando archivo"));
      err.status = res.status;
      throw err;
    }
    const contentB64 = String(res.data?.content || "");
    const sha = String(res.data?.sha || "");
    const jsonText = base64ToUtf8(contentB64);
    const parsed = JSON.parse(jsonText);
    return { record: normalizeRecord(parsed, quoteId), sha };
  }
  async function writeQuoteFileRaw(quoteId, record, commitMessage, cfg, expectedSha) {
    const path = getQuoteFilePath(quoteId);
    const putUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${path}`;
    const contentStr = JSON.stringify(record, null, 2) + "\n";
    const payload = {
      message: commitMessage,
      content: utf8ToBase64(contentStr),
      branch: cfg.branch
    };
    if (expectedSha) {
      payload.sha = expectedSha;
    }
    const res = await githubRequest(putUrl, {
      method: "PUT",
      token: cfg.token,
      body: payload
    });
    if (!res.ok) {
      const err = new Error(String(res.data?.message || res.statusText || "Error guardando archivo"));
      err.status = res.status;
      throw err;
    }
    const contentObj = res.data?.content;
    return String(contentObj?.sha || expectedSha || "");
  }
  async function verifyRepoKeyValid(cfg) {
    const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}?t=${Date.now()}`;
    const res = await githubRequest(url, { token: cfg.token });
    return res.ok;
  }
  function buildAdminErrorMessage(err, fallback) {
    const status = err?.status;
    const rawMsg = err instanceof Error ? err.message : fallback;
    if (status === 401 || /bad credentials/i.test(rawMsg)) {
      return "Error 401: El token de GitHub es inv\xE1lido o expir\xF3. Verificalo en Configuraci\xF3n de Conexi\xF3n.";
    }
    if (status === 403) {
      return "Error 403: Permisos insuficientes en GitHub (requiere permiso de escritura Contents/repo).";
    }
    if (status === 409) {
      return "Conflicto de actualizaci\xF3n simult\xE1nea en GitHub. Reintent\xE1 guardar en un segundo.";
    }
    return rawMsg || fallback;
  }
  var ClientAccessError = class extends Error {
    constructor(code, message) {
      super(message);
      this.code = code;
    }
  };
  async function fetchPublicQuoteWithAccessKey(quoteId, accessKey, repoOverride) {
    const cleanId = clampStr(quoteId, 128);
    const cleanKey = sanitizeAccessKey(accessKey);
    if (!cleanId || !VALID_ID_REGEX.test(cleanId)) {
      throw new ClientAccessError("NOT_FOUND", "El enlace del presupuesto no es v\xE1lido.");
    }
    if (!cleanKey) {
      throw new ClientAccessError("INVALID_KEY", "Ingres\xE1 tu llave de acceso para continuar.");
    }
    const cfg = resolveQuotesRepoConfig({ ...repoOverride, token: cleanKey });
    try {
      const found = await fetchQuoteFileRaw(cleanId, cfg);
      if (!found) {
        const repoOk = await verifyRepoKeyValid(cfg).catch(() => false);
        if (!repoOk) {
          throw new ClientAccessError(
            "INVALID_KEY",
            "La llave de acceso ingresada no es v\xE1lida o fue deshabilitada. Verificala con NISSA."
          );
        }
        return null;
      }
      return sanitizeQuoteForClient(found.record);
    } catch (err) {
      if (err instanceof ClientAccessError) throw err;
      const status = err?.status;
      if (status === 401 || status === 403) {
        throw new ClientAccessError(
          "INVALID_KEY",
          "La llave de acceso ingresada no es v\xE1lida o fue deshabilitada. Verificala con NISSA."
        );
      }
      throw new ClientAccessError(
        "CONNECTION",
        "No pudimos verificar el presupuesto en este momento. Comprob\xE1 tu conexi\xF3n e intent\xE1 nuevamente."
      );
    }
  }
  async function submitClientQuoteAcceptance(quoteId, accessKey, input, repoOverride) {
    const cleanId = clampStr(quoteId, 128);
    const cleanKey = sanitizeAccessKey(accessKey);
    if (!cleanId || cleanId.length < 4 || !VALID_ID_REGEX.test(cleanId)) {
      throw new ClientAccessError("NOT_FOUND", "El enlace del presupuesto no es v\xE1lido.");
    }
    if (!cleanKey) {
      throw new ClientAccessError("INVALID_KEY", "Ingres\xE1 tu llave de acceso para continuar.");
    }
    const firstName = clampStr(input.customerFirstName, 60);
    const lastName = clampStr(input.customerLastName, 60);
    const customerName = [firstName, lastName].filter(Boolean).join(" ");
    const customerDni = clampStr(input.customerDni, 30);
    const customerPhone = clampStr(input.customerPhone, 40);
    const customerEmail = clampStr(input.customerEmail, 120);
    const customerAddress = clampStr(input.customerAddress, 200);
    if (firstName.length < 2) {
      throw new ClientAccessError("VALIDATION", "Ingres\xE1 tu nombre.");
    }
    if (lastName.length < 2) {
      throw new ClientAccessError("VALIDATION", "Ingres\xE1 tu apellido.");
    }
    if (customerDni.replace(/\D/g, "").length < 5 && customerDni.length < 5) {
      throw new ClientAccessError("VALIDATION", "Ingres\xE1 un DNI v\xE1lido para registrar tu ingreso.");
    }
    if (customerPhone.length < 6) {
      throw new ClientAccessError("VALIDATION", "Ingres\xE1 un n\xFAmero de tel\xE9fono o WhatsApp v\xE1lido.");
    }
    if (!customerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
      throw new ClientAccessError("VALIDATION", "Ingres\xE1 un correo electr\xF3nico v\xE1lido.");
    }
    if (!input.acceptedTerms) {
      throw new ClientAccessError("VALIDATION", "Ten\xE9s que aceptar los t\xE9rminos y condiciones para continuar.");
    }
    const allowedMethods = ["pin", "password", "pattern", "none"];
    let unlockMethod = allowedMethods.includes(input.unlockMethod) ? input.unlockMethod : "none";
    const unlockCode = clampStr(input.unlockCode, 64);
    const rawPattern = Array.isArray(input.unlockPattern) ? input.unlockPattern.map((n) => Math.trunc(Number(n))).filter((n) => Number.isInteger(n) && n >= 0 && n <= 8).slice(0, 9) : [];
    if (unlockMethod === "pattern") {
      if (rawPattern.length > 0 && rawPattern.length < 4) {
        throw new ClientAccessError(
          "VALIDATION",
          "Si dibuj\xE1s un patr\xF3n de desbloqueo, un\xED al menos 4 puntos (o seleccion\xE1 Sin clave)."
        );
      }
      if (rawPattern.length === 0) {
        unlockMethod = "none";
      }
    } else if ((unlockMethod === "pin" || unlockMethod === "password") && !unlockCode) {
      unlockMethod = "none";
    }
    const cfg = resolveQuotesRepoConfig({ ...repoOverride, token: cleanKey });
    let latest = null;
    try {
      latest = await fetchQuoteFileRaw(cleanId, cfg);
    } catch (err) {
      const status = err?.status;
      if (status === 401 || status === 403) {
        throw new ClientAccessError(
          "INVALID_KEY",
          "Tu llave de acceso ya no es v\xE1lida o fue revocada. Consult\xE1 con NISSA."
        );
      }
      throw new ClientAccessError(
        "CONNECTION",
        "No pudimos confirmar tu respuesta por un problema de conexi\xF3n. Intent\xE1 nuevamente."
      );
    }
    if (!latest) {
      throw new ClientAccessError("NOT_FOUND", "Este presupuesto ya no est\xE1 disponible.");
    }
    if (latest.record.status !== "pendiente" || latest.record.clientSubmission) {
      throw new ClientAccessError("ALREADY_RESPONDED", "Este presupuesto ya fue confirmado anteriormente.");
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const prevStatus = latest.record.status;
    const prevMeta = getStatusMeta(prevStatus);
    const nextMeta = getStatusMeta("aceptado");
    const submission = {
      quoteId: cleanId,
      customerFirstName: firstName,
      customerLastName: lastName,
      customerName,
      customerDni,
      customerPhone,
      customerEmail,
      ...customerAddress ? { customerAddress } : {},
      ...clampStr(input.deviceColorOrImei, 120) ? { deviceColorOrImei: clampStr(input.deviceColorOrImei, 120) } : {},
      unlockMethod,
      unlockCode: unlockMethod === "pin" || unlockMethod === "password" ? unlockCode : "",
      unlockPattern: unlockMethod === "pattern" ? rawPattern : [],
      ...clampStr(input.unlockNotes, 400) ? { unlockNotes: clampStr(input.unlockNotes, 400) } : {},
      ...clampStr(input.customerNotes, 800) ? { customerNotes: clampStr(input.customerNotes, 800) } : {},
      acceptedTerms: true,
      submittedAt: nowIso
    };
    const nextStatusHistory = [
      ...latest.record.statusHistory || [],
      {
        id: makeEventId(),
        previousStatus: prevStatus,
        previousLabel: prevMeta.label,
        status: "aceptado",
        label: nextMeta.label,
        timestamp: nowIso,
        note: "Aceptado digitalmente por el cliente",
        actor: "client"
      }
    ].slice(-100);
    const nextInterventionHistory = [
      ...latest.record.interventionHistory || [],
      {
        id: makeEventId(),
        message: `Cliente acept\xF3 digitalmente el presupuesto (${customerName} \xB7 Tel: ${customerPhone})`,
        category: "client",
        actor: "client",
        timestamp: nowIso
      }
    ].slice(-100);
    const updatedRecord = {
      ...latest.record,
      clientFirstName: firstName,
      clientLastName: lastName,
      clientName: customerName,
      clientDni: customerDni,
      clientPhone: customerPhone,
      clientWhatsapp: latest.record.clientWhatsapp || customerPhone,
      clientEmail: customerEmail,
      ...customerAddress ? { clientAddress: customerAddress } : {},
      status: "aceptado",
      clientResponse: "accepted",
      acceptedAt: nowIso,
      updatedAt: nowIso,
      clientSubmission: submission,
      statusHistory: nextStatusHistory,
      interventionHistory: nextInterventionHistory
    };
    try {
      await writeQuoteFileRaw(
        cleanId,
        updatedRecord,
        `NISSA: aceptaci\xF3n cliente ${updatedRecord.quoteNumber}`,
        cfg,
        latest.sha
      );
      return sanitizeQuoteForClient(updatedRecord);
    } catch (err) {
      const status = err?.status;
      if (status === 409) {
        const check = await fetchQuoteFileRaw(cleanId, cfg).catch(() => null);
        if (check && (check.record.status !== "pendiente" || check.record.clientSubmission)) {
          throw new ClientAccessError(
            "ALREADY_RESPONDED",
            "Este presupuesto ya fue confirmado anteriormente."
          );
        }
        throw new ClientAccessError(
          "CONNECTION",
          "El presupuesto se actualiz\xF3 al mismo tiempo. Presion\xE1 Continuar nuevamente."
        );
      }
      if (status === 401 || status === 403) {
        throw new ClientAccessError(
          "INVALID_KEY",
          "No se pudo autorizar el env\xEDo con tu llave de acceso. Verificala con NISSA."
        );
      }
      throw new ClientAccessError(
        "CONNECTION",
        "No se pudo confirmar el guardado de tu aceptaci\xF3n. Intent\xE1 nuevamente."
      );
    }
  }
  async function submitClientQuoteRejection(quoteId, accessKey, reason, repoOverride) {
    const cleanId = clampStr(quoteId, 128);
    const cleanKey = sanitizeAccessKey(accessKey);
    if (!cleanId || cleanId.length < 4 || !VALID_ID_REGEX.test(cleanId)) {
      throw new ClientAccessError("NOT_FOUND", "El enlace del presupuesto no es v\xE1lido.");
    }
    if (!cleanKey) {
      throw new ClientAccessError("INVALID_KEY", "Ingres\xE1 tu llave de acceso para continuar.");
    }
    const cfg = resolveQuotesRepoConfig({ ...repoOverride, token: cleanKey });
    const latest = await fetchQuoteFileRaw(cleanId, cfg).catch((err) => {
      const status = err?.status;
      if (status === 401 || status === 403) {
        throw new ClientAccessError("INVALID_KEY", "Tu llave de acceso ya no es v\xE1lida o fue revocada.");
      }
      throw new ClientAccessError("CONNECTION", "Error de conexi\xF3n al registrar el rechazo. Reintent\xE1.");
    });
    if (!latest) {
      throw new ClientAccessError("NOT_FOUND", "Este presupuesto ya no est\xE1 disponible.");
    }
    if (latest.record.status !== "pendiente") {
      throw new ClientAccessError("ALREADY_RESPONDED", "Este presupuesto ya tuvo una respuesta registrada.");
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const cleanReason = clampStr(reason, 500);
    const prevStatus = latest.record.status;
    const prevMeta = getStatusMeta(prevStatus);
    const nextMeta = getStatusMeta("rechazado");
    const updatedRecord = {
      ...latest.record,
      status: "rechazado",
      clientResponse: "rejected",
      rejectionReason: cleanReason,
      rejectedAt: nowIso,
      updatedAt: nowIso,
      statusHistory: [
        ...latest.record.statusHistory || [],
        {
          id: makeEventId(),
          previousStatus: prevStatus,
          previousLabel: prevMeta.label,
          status: "rechazado",
          label: nextMeta.label,
          timestamp: nowIso,
          ...cleanReason ? { note: cleanReason } : {},
          actor: "client"
        }
      ].slice(-100),
      interventionHistory: [
        ...latest.record.interventionHistory || [],
        {
          id: makeEventId(),
          message: `Cliente rechaz\xF3 el presupuesto${cleanReason ? ` (Motivo: ${cleanReason})` : ""}`,
          category: "client",
          actor: "client",
          timestamp: nowIso
        }
      ].slice(-100)
    };
    try {
      await writeQuoteFileRaw(
        cleanId,
        updatedRecord,
        `NISSA: rechazo cliente ${updatedRecord.quoteNumber}`,
        cfg,
        latest.sha
      );
      return sanitizeQuoteForClient(updatedRecord);
    } catch (err) {
      const status = err?.status;
      if (status === 401 || status === 403) {
        throw new ClientAccessError("INVALID_KEY", "La llave de acceso no tiene permiso para registrar la respuesta.");
      }
      throw new ClientAccessError("CONNECTION", "No se pudo guardar el rechazo. Por favor intent\xE1 de nuevo.");
    }
  }
  async function listManualQuotes(repoCfg) {
    const cfg = resolveQuotesRepoConfig(repoCfg);
    if (!cfg.token) {
      throw new Error("Configur\xE1 tu Token de GitHub en \u2699\uFE0F Conexi\xF3n para gestionar presupuestos.");
    }
    const dirUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${QUOTES_FOLDER_PATH}?ref=${encodeURIComponent(
      cfg.branch
    )}&t=${Date.now()}`;
    const dirRes = await githubRequest(dirUrl, { token: cfg.token });
    if (dirRes.status === 404) {
      return [];
    }
    if (!dirRes.ok) {
      const err = new Error(String(dirRes.data?.message || dirRes.statusText || "Error listando presupuestos"));
      err.status = dirRes.status;
      throw new Error(buildAdminErrorMessage(err, "No se pudieron cargar los presupuestos desde GitHub."));
    }
    const entries = Array.isArray(dirRes.data) ? dirRes.data : [];
    const quoteIds = entries.filter((item) => item && item.type === "file" && typeof item.name === "string" && item.name.endsWith(".json")).map((item) => String(item.name).replace(/\.json$/i, "")).filter((id) => VALID_ID_REGEX.test(id));
    const results = [];
    const batchSize = 6;
    for (let i = 0; i < quoteIds.length; i += batchSize) {
      const chunk = quoteIds.slice(i, i + batchSize);
      const loaded = await Promise.all(
        chunk.map(async (qId) => {
          try {
            const found = await fetchQuoteFileRaw(qId, cfg);
            return found ? found.record : null;
          } catch {
            return null;
          }
        })
      );
      loaded.forEach((rec) => {
        if (rec) results.push(rec);
      });
    }
    results.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    return results;
  }
  async function getManualQuoteById(quoteId, repoCfg) {
    const cfg = resolveQuotesRepoConfig(repoCfg);
    if (!cfg.token) {
      throw new Error("Configur\xE1 tu Token de GitHub en \u2699\uFE0F Conexi\xF3n.");
    }
    const found = await fetchQuoteFileRaw(quoteId, cfg);
    return found ? found.record : null;
  }
  async function createManualQuote(input, repoCfg) {
    const cfg = resolveQuotesRepoConfig(repoCfg);
    if (!cfg.token) {
      throw new Error("Configur\xE1 tu Token de GitHub en \u2699\uFE0F Conexi\xF3n antes de crear un presupuesto.");
    }
    const deviceCategory = normalizeDeviceCategory(input.deviceCategory);
    const deviceModel = clampStr(input.deviceModel, 120);
    const repairTitle = clampStr(input.repairTitle, 180);
    const priceNum = parseFlexiblePrice(input.estimatedPrice);
    if (!deviceModel || !repairTitle || Number.isNaN(priceNum) || priceNum <= 0 || priceNum > 1e8) {
      throw new Error("Complet\xE1 modelo del equipo, reparaci\xF3n solicitada y un precio v\xE1lido mayor a 0.");
    }
    const quoteId = generateQuoteId();
    const quoteNumber = generateQuoteNumber();
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const firstName = clampStr(input.clientFirstName, 60);
    const lastName = clampStr(input.clientLastName, 60);
    const clientName = clampStr(input.clientName, 120) || [firstName, lastName].filter(Boolean).join(" ");
    const record = {
      id: quoteId,
      quoteNumber,
      deviceCategory,
      deviceBrand: clampStr(input.deviceBrand, 60),
      deviceModel,
      deviceSerialOrImei: clampStr(input.deviceSerialOrImei, 80),
      deviceReceptionState: clampStr(input.deviceReceptionState, 400),
      clientFirstName: firstName,
      clientLastName: lastName,
      clientName,
      clientDni: clampStr(input.clientDni, 30),
      clientPhone: clampStr(input.clientPhone, 40),
      clientWhatsapp: clampStr(input.clientWhatsapp || input.clientPhone, 40),
      clientEmail: clampStr(input.clientEmail, 120),
      clientAddress: clampStr(input.clientAddress, 200),
      repairTitle,
      diagnosis: clampStr(input.diagnosis, 1200),
      workToPerform: clampStr(input.workToPerform, 1200),
      estimatedPrice: Math.round(priceNum * 100) / 100,
      currency: clampStr(input.currency || "ARS", 8) === "USD" ? "USD" : "ARS",
      warrantyText: clampStr(input.warrantyText, 200),
      estimatedTime: clampStr(input.estimatedTime, 80),
      notesForClient: clampStr(input.notesForClient, 1e3),
      requireDeviceAccess: input.requireDeviceAccess !== false,
      status: "pendiente",
      clientResponse: "pending",
      statusHistory: [
        {
          id: makeEventId(),
          status: "pendiente",
          label: "Presupuesto emitido",
          timestamp: nowIso,
          actor: "admin"
        }
      ],
      clientSubmission: null,
      privateNotes: clampStr(input.privateNotes, 4e3),
      customComponents: [],
      hiddenDefaultComponents: [],
      inspectionEntry: null,
      inspectionDelivery: null,
      interventionHistory: [
        {
          id: makeEventId(),
          message: `Presupuesto ${quoteNumber} creado (${DEVICE_CATEGORY_LABELS[deviceCategory].label}: ${[
            clampStr(input.deviceBrand, 60),
            deviceModel
          ].filter(Boolean).join(" ")})`,
          category: "edit",
          actor: "admin",
          timestamp: nowIso
        }
      ],
      createdAt: nowIso,
      updatedAt: nowIso
    };
    try {
      await writeQuoteFileRaw(
        quoteId,
        record,
        `NISSA: crear presupuesto ${quoteNumber} (${deviceModel})`,
        cfg
      );
      return record;
    } catch (err) {
      throw new Error(buildAdminErrorMessage(err, "No se pudo guardar el presupuesto en GitHub."));
    }
  }
  async function mutateQuoteWithRetry(quoteId, commitMsg, mutator, repoCfg) {
    if (!quoteId || !VALID_ID_REGEX.test(quoteId)) {
      throw new Error("ID de presupuesto inv\xE1lido.");
    }
    const cfg = resolveQuotesRepoConfig(repoCfg);
    if (!cfg.token) {
      throw new Error("Configur\xE1 tu Token de GitHub en \u2699\uFE0F Conexi\xF3n.");
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      const found = await fetchQuoteFileRaw(quoteId, cfg);
      if (!found) {
        throw new Error("El presupuesto no existe o fue eliminado.");
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const nextRecord = mutator(found.record, nowIso);
      try {
        await writeQuoteFileRaw(quoteId, nextRecord, commitMsg, cfg, found.sha);
        return nextRecord;
      } catch (err) {
        const status = err?.status;
        if (status === 409 && attempt === 0) {
          continue;
        }
        throw new Error(buildAdminErrorMessage(err, "No se pudieron guardar los cambios en GitHub."));
      }
    }
    throw new Error("No se pudo completar la actualizaci\xF3n tras conflicto de versi\xF3n.");
  }
  async function updateManualQuote(quoteId, input, repoCfg) {
    const deviceModel = clampStr(input.deviceModel, 120);
    const repairTitle = clampStr(input.repairTitle, 180);
    const priceNum = parseFlexiblePrice(input.estimatedPrice);
    if (!deviceModel || !repairTitle || Number.isNaN(priceNum) || priceNum <= 0 || priceNum > 1e8) {
      throw new Error("Complet\xE1 modelo del equipo, trabajo a realizar y un precio v\xE1lido mayor a 0.");
    }
    return mutateQuoteWithRetry(
      quoteId,
      `NISSA: actualizar presupuesto ${quoteId}`,
      (cur, nowIso) => {
        const firstName = input.clientFirstName !== void 0 ? clampStr(input.clientFirstName, 60) : clampStr(cur.clientFirstName, 60);
        const lastName = input.clientLastName !== void 0 ? clampStr(input.clientLastName, 60) : clampStr(cur.clientLastName, 60);
        const explicitFull = input.clientName !== void 0 ? clampStr(input.clientName, 120) : "";
        const clientName = explicitFull || [firstName, lastName].filter(Boolean).join(" ") || cur.clientName || "";
        const clientPhone = input.clientPhone !== void 0 ? clampStr(input.clientPhone, 40) : clampStr(cur.clientPhone, 40);
        const clientWhatsapp = input.clientWhatsapp !== void 0 || input.clientPhone !== void 0 ? clampStr(input.clientWhatsapp || input.clientPhone, 40) : clampStr(cur.clientWhatsapp || cur.clientPhone, 40);
        const nextBrand = input.deviceBrand !== void 0 ? clampStr(input.deviceBrand, 60) : clampStr(cur.deviceBrand, 60);
        const nextCurrency = input.currency !== void 0 ? clampStr(input.currency, 8) === "USD" ? "USD" : "ARS" : cur.currency === "USD" ? "USD" : "ARS";
        const nextPrice = Math.round(priceNum * 100) / 100;
        return {
          ...cur,
          deviceCategory: normalizeDeviceCategory(input.deviceCategory ?? cur.deviceCategory),
          deviceBrand: nextBrand,
          deviceModel,
          deviceSerialOrImei: input.deviceSerialOrImei !== void 0 ? clampStr(input.deviceSerialOrImei, 80) : clampStr(cur.deviceSerialOrImei, 80),
          deviceReceptionState: input.deviceReceptionState !== void 0 ? clampStr(input.deviceReceptionState, 400) : clampStr(cur.deviceReceptionState, 400),
          clientFirstName: firstName,
          clientLastName: lastName,
          clientName,
          clientDni: input.clientDni !== void 0 ? clampStr(input.clientDni, 30) : clampStr(cur.clientDni, 30),
          clientPhone,
          clientWhatsapp,
          clientEmail: input.clientEmail !== void 0 ? clampStr(input.clientEmail, 120) : clampStr(cur.clientEmail, 120),
          clientAddress: input.clientAddress !== void 0 ? clampStr(input.clientAddress, 200) : clampStr(cur.clientAddress, 200),
          repairTitle,
          diagnosis: input.diagnosis !== void 0 ? clampStr(input.diagnosis, 1200) : clampStr(cur.diagnosis, 1200),
          workToPerform: input.workToPerform !== void 0 ? clampStr(input.workToPerform, 1200) : clampStr(cur.workToPerform, 1200),
          estimatedPrice: nextPrice,
          currency: nextCurrency,
          warrantyText: input.warrantyText !== void 0 ? clampStr(input.warrantyText, 200) : clampStr(cur.warrantyText, 200),
          estimatedTime: input.estimatedTime !== void 0 ? clampStr(input.estimatedTime, 80) : clampStr(cur.estimatedTime, 80),
          notesForClient: input.notesForClient !== void 0 ? clampStr(input.notesForClient, 1e3) : clampStr(cur.notesForClient, 1e3),
          privateNotes: input.privateNotes !== void 0 ? clampStr(input.privateNotes, 4e3) : clampStr(cur.privateNotes, 4e3),
          requireDeviceAccess: input.requireDeviceAccess !== void 0 ? input.requireDeviceAccess !== false : cur.requireDeviceAccess !== false,
          interventionHistory: [
            ...cur.interventionHistory || [],
            {
              id: makeEventId(),
              message: `Presupuesto actualizado (${[nextBrand, deviceModel].filter(Boolean).join(" ")} \xB7 ${nextCurrency === "USD" ? "USD " : "$"}${nextPrice.toLocaleString("es-AR")})`,
              category: "edit",
              actor: "admin",
              timestamp: nowIso
            }
          ].slice(-100),
          updatedAt: nowIso
        };
      },
      repoCfg
    );
  }
  var VALID_QUOTE_STATUSES = [
    "pendiente",
    "aceptado",
    "equipo_recibido",
    "en_diagnostico",
    "en_revision",
    "esperando_autorizacion",
    "esperando_repuesto",
    "en_reparacion",
    "en_pruebas",
    "reparacion_finalizada",
    "listo",
    "entregado",
    "cancelado",
    "rechazado"
  ];
  async function updateManualQuoteStatus(quoteId, status, note, repoCfg) {
    if (!VALID_QUOTE_STATUSES.includes(status)) {
      throw new Error("Estado inv\xE1lido.");
    }
    const cleanNote = clampStr(note, 300);
    const nextMeta = getStatusMeta(status);
    return mutateQuoteWithRetry(
      quoteId,
      `NISSA: estado ${status} en ${quoteId}`,
      (cur, nowIso) => {
        const prevStatus = cur.status;
        const prevMeta = getStatusMeta(prevStatus);
        return {
          ...cur,
          status,
          statusHistory: [
            ...cur.statusHistory || [],
            {
              id: makeEventId(),
              previousStatus: prevStatus,
              previousLabel: prevMeta.label,
              status,
              label: nextMeta.label,
              timestamp: nowIso,
              ...cleanNote ? { note: cleanNote } : {},
              actor: "admin"
            }
          ].slice(-100),
          interventionHistory: [
            ...cur.interventionHistory || [],
            {
              id: makeEventId(),
              message: `Estado: "${prevMeta.label}" \u2192 "${nextMeta.label}"${cleanNote ? ` \u2014 ${cleanNote}` : ""}`,
              category: "status",
              actor: "admin",
              timestamp: nowIso
            }
          ].slice(-100),
          updatedAt: nowIso
        };
      },
      repoCfg
    );
  }
  async function saveQuoteInspection(quoteId, sheetType, sheet, customComponents, hiddenDefaultComponents, repoCfg) {
    const allowedStates = [
      "funciona",
      "no_funciona",
      "con_fallas",
      "no_probado",
      "no_corresponde"
    ];
    const normalizedItems = {};
    for (const [k, v] of Object.entries(sheet.items || {})) {
      const cleanKey = clampStr(k, 80);
      if (cleanKey && allowedStates.includes(v)) {
        normalizedItems[cleanKey] = v;
      }
    }
    const normalizedItemNotes = {};
    if (sheet.itemNotes) {
      for (const [k, v] of Object.entries(sheet.itemNotes)) {
        const cleanKey = clampStr(k, 80);
        const cleanVal = clampStr(v, 200);
        if (cleanKey && cleanVal) {
          normalizedItemNotes[cleanKey] = cleanVal;
        }
      }
    }
    const sheetTitle = sheetType === "entry" ? "Ficha t\xE9cnica de ingreso" : "Ficha t\xE9cnica de entrega";
    return mutateQuoteWithRetry(
      quoteId,
      `NISSA: ${sheetTitle} (${quoteId})`,
      (cur, nowIso) => {
        const cleanSheet = {
          notes: clampStr(sheet.notes, 1500),
          items: normalizedItems,
          itemNotes: normalizedItemNotes,
          updatedAt: nowIso
        };
        return {
          ...cur,
          [sheetType === "entry" ? "inspectionEntry" : "inspectionDelivery"]: cleanSheet,
          customComponents: Array.isArray(customComponents) ? customComponents.map((c) => clampStr(c, 80)).filter(Boolean).slice(0, 40) : cur.customComponents || [],
          hiddenDefaultComponents: Array.isArray(hiddenDefaultComponents) ? hiddenDefaultComponents.map((c) => clampStr(c, 80)).filter(Boolean).slice(0, 40) : cur.hiddenDefaultComponents || [],
          interventionHistory: [
            ...cur.interventionHistory || [],
            {
              id: makeEventId(),
              message: `${sheetTitle} guardada (${Object.keys(normalizedItems).length} componentes)`,
              category: "inspection",
              actor: "admin",
              timestamp: nowIso
            }
          ].slice(-100),
          updatedAt: nowIso
        };
      },
      repoCfg
    );
  }
  async function saveQuotePrivateNotes(quoteId, privateNotes, repoCfg) {
    return mutateQuoteWithRetry(
      quoteId,
      `NISSA: nota privada en ${quoteId}`,
      (cur, nowIso) => ({
        ...cur,
        privateNotes: clampStr(privateNotes, 4e3),
        interventionHistory: [
          ...cur.interventionHistory || [],
          {
            id: makeEventId(),
            message: "Notas privadas del administrador actualizadas",
            category: "note",
            actor: "admin",
            timestamp: nowIso
          }
        ].slice(-100),
        updatedAt: nowIso
      }),
      repoCfg
    );
  }
  async function updateQuoteClientNotesOnly(quoteId, notesForClient, repoCfg) {
    return mutateQuoteWithRetry(
      quoteId,
      `NISSA: observaciones cliente en ${quoteId}`,
      (cur, nowIso) => ({
        ...cur,
        notesForClient: clampStr(notesForClient, 1e3),
        interventionHistory: [
          ...cur.interventionHistory || [],
          {
            id: makeEventId(),
            message: "Observaciones p\xFAblicas para el cliente actualizadas",
            category: "note",
            actor: "admin",
            timestamp: nowIso
          }
        ].slice(-100),
        updatedAt: nowIso
      }),
      repoCfg
    );
  }
  async function addQuoteIntervention(quoteId, message, category = "tech", repoCfg) {
    const cleanMsg = clampStr(message, 500);
    if (!cleanMsg) {
      throw new Error("Escrib\xED una descripci\xF3n de la intervenci\xF3n.");
    }
    return mutateQuoteWithRetry(
      quoteId,
      `NISSA: intervenci\xF3n en ${quoteId}`,
      (cur, nowIso) => ({
        ...cur,
        interventionHistory: [
          ...cur.interventionHistory || [],
          {
            id: makeEventId(),
            message: cleanMsg,
            category,
            actor: "admin",
            timestamp: nowIso
          }
        ].slice(-100),
        updatedAt: nowIso
      }),
      repoCfg
    );
  }
  async function deleteManualQuote(quoteId, repoCfg) {
    if (!quoteId || !VALID_ID_REGEX.test(quoteId)) {
      throw new Error("ID de presupuesto inv\xE1lido.");
    }
    const cfg = resolveQuotesRepoConfig(repoCfg);
    if (!cfg.token) {
      throw new Error("Configur\xE1 tu Token de GitHub en \u2699\uFE0F Conexi\xF3n.");
    }
    const found = await fetchQuoteFileRaw(quoteId, cfg);
    if (!found) {
      return;
    }
    const path = getQuoteFilePath(quoteId);
    const delUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${path}`;
    const res = await githubRequest(delUrl, {
      method: "DELETE",
      token: cfg.token,
      body: {
        message: `NISSA: eliminar presupuesto ${found.record.quoteNumber || quoteId}`,
        sha: found.sha,
        branch: cfg.branch
      }
    });
    if (!res.ok) {
      const err = new Error(String(res.data?.message || res.statusText || "Error eliminando presupuesto"));
      err.status = res.status;
      throw new Error(buildAdminErrorMessage(err, "No se pudo eliminar el presupuesto de GitHub."));
    }
  }
  function extractInternalQuoteData(record) {
    if (!record) {
      return {
        quoteId: "",
        privateNotes: "",
        customComponents: [],
        hiddenDefaultComponents: [],
        inspectionEntry: null,
        inspectionDelivery: null,
        interventionHistory: []
      };
    }
    return {
      quoteId: record.id,
      privateNotes: record.privateNotes || "",
      customComponents: Array.isArray(record.customComponents) ? record.customComponents : [],
      hiddenDefaultComponents: Array.isArray(record.hiddenDefaultComponents) ? record.hiddenDefaultComponents : [],
      inspectionEntry: record.inspectionEntry ?? null,
      inspectionDelivery: record.inspectionDelivery ?? null,
      interventionHistory: Array.isArray(record.interventionHistory) ? record.interventionHistory : [],
      updatedAt: record.updatedAt
    };
  }
  if (typeof window !== "undefined") {
    window.NissaGithubQuotes = {
      DEFAULT_GITHUB_QUOTES_CONFIG,
      DEVICE_CATEGORY_LABELS,
      QUOTE_STATUS_LIST,
      INSPECTION_STATUS_OPTIONS,
      INSPECTION_PRESETS,
      getStatusMeta,
      parseFlexiblePrice,
      normalizeDeviceCategory,
      generateQuoteId,
      generateQuoteNumber,
      resolveQuotesRepoConfig,
      sanitizeQuoteForClient,
      extractInternalQuoteData,
      fetchPublicQuoteWithAccessKey,
      submitClientQuoteAcceptance,
      submitClientQuoteRejection,
      listManualQuotes,
      getManualQuoteById,
      createManualQuote,
      updateManualQuote,
      updateQuoteClientNotesOnly,
      updateManualQuoteStatus,
      saveQuoteInspection,
      saveQuotePrivateNotes,
      addQuoteIntervention,
      deleteManualQuote
    };
  }
})();
