// Cotizador de Reparaciones NISSA
let widgetCategory = null;
let selectedBrand = '';
let selectedModelObj = null;
let selectedRepairId = '';
let selectedRepairIds = [];
let selectedConsoleId = '';
let selectedConsoleServiceId = '';
let selectedConsoleServiceIds = [];
let selectedMandoId = '';
let selectedMandoServiceId = '';
let selectedMandoServiceIds = [];
let selectedCompServiceId = '';
let selectedCompServiceIds = [];
let selectedWarrantyId = 'estandar';

function getWarrantyAdjustments() {
  const custom = (typeof PRECIOS_WIDGET !== 'undefined' && PRECIOS_WIDGET && PRECIOS_WIDGET.warrantyAdjustments) || {};
  const toNum = (v, def) => {
    const n = Number(v);
    return isNaN(n) ? def : n;
  };
  return {
    basic: toNum(custom.basic, -20),
    estandar: toNum(custom.estandar, 0),
    ultra: toNum(custom.ultra, 30)
  };
}

function getMultiRepairDiscounts() {
  const custom = (typeof PRECIOS_WIDGET !== 'undefined' && PRECIOS_WIDGET && PRECIOS_WIDGET.multiRepairDiscounts) || {};
  const toPct = (v) => {
    const n = Number(v);
    return (!isNaN(n) && n > 0) ? Math.min(95, Math.round(n)) : 0;
  };
  return {
    2: toPct(custom['2'] ?? custom[2]),
    3: toPct(custom['3'] ?? custom[3]),
    4: toPct(custom['4'] ?? custom[4])
  };
}

function getMultiRepairDiscountPercent(count) {
  const n = Number(count) || 0;
  if (n < 2) return 0;
  const rules = getMultiRepairDiscounts();
  if (n >= 4) {
    return rules[4] || rules[3] || rules[2] || 0;
  }
  if (n === 3) {
    return rules[3] || rules[2] || 0;
  }
  return rules[2] || 0;
}

const WIDGET_WARRANTIES = [
  {
    id: 'basic',
    name: 'Sin garantía',
    dias: 0,
    icon: '⚡',
    badgeClass: 'basic',
    duracionText: 'Sin cobertura de garantía'
  },
  {
    id: 'estandar',
    name: 'Estándar',
    dias: 30,
    icon: '⭐',
    badgeClass: 'estandar',
    duracionText: '30 días de garantía'
  },
  {
    id: 'ultra',
    name: 'Extendida',
    dias: 90,
    icon: '🚀',
    badgeClass: 'ultra',
    duracionText: '90 días de garantía'
  }
];

function getDynamicWarranties() {
  const adj = getWarrantyAdjustments();
  const customLabels = (typeof PRECIOS_WIDGET !== 'undefined' && PRECIOS_WIDGET && PRECIOS_WIDGET.warrantyLabels) || {};
  return WIDGET_WARRANTIES.map(w => {
    const pct = adj[w.id] ?? 0;
    const lbl = customLabels[w.id] || {};
    const name = (lbl.name && String(lbl.name).trim()) ? String(lbl.name).trim() : w.name;
    const duracionText = (lbl.duracionText && String(lbl.duracionText).trim()) ? String(lbl.duracionText).trim() : w.duracionText;
    return {
      ...w,
      name,
      duracionText,
      percent: pct,
      extraLabel: duracionText
    };
  });
}

function getResolvedWarrantyDuration(repairObjs, wObj) {
  const list = Array.isArray(repairObjs) ? repairObjs : (repairObjs ? [repairObjs] : []);
  if (list.length === 1 && list[0] && typeof list[0] === 'object') {
    const repairObj = list[0];
    if (wObj.id === 'basic' && repairObj.timeBasic && String(repairObj.timeBasic).trim() !== '') {
      return String(repairObj.timeBasic).trim();
    }
    if (wObj.id === 'estandar' && repairObj.timeEstandar && String(repairObj.timeEstandar).trim() !== '') {
      return String(repairObj.timeEstandar).trim();
    }
    if (wObj.id === 'ultra' && repairObj.timeUltra && String(repairObj.timeUltra).trim() !== '') {
      return String(repairObj.timeUltra).trim();
    }
  }
  return wObj.duracionText || wObj.name;
}

function getResolvedUltraGiftText(repairObjs) {
  const list = Array.isArray(repairObjs) ? repairObjs : (repairObjs ? [repairObjs] : []);
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (r && typeof r === 'object' && r.giftTextUltra && String(r.giftTextUltra).trim() !== '') {
      return String(r.giftTextUltra).trim();
    }
  }
  const globalGift = (typeof PRECIOS_WIDGET !== 'undefined' && PRECIOS_WIDGET && PRECIOS_WIDGET.warrantyLabels && PRECIOS_WIDGET.warrantyLabels.ultra && PRECIOS_WIDGET.warrantyLabels.ultra.giftText) || '';
  return String(globalGift).trim();
}

function escapeWidgetHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeSetStyle(id, prop, value) {
  const el = document.getElementById(id);
  if (el) el.style[prop] = value;
}
function safeSetText(id, text) {
  const el = document.getElementById(id);
  if (el) el.innerText = text;
}
function safeSetValue(id, val) {
  const el = document.getElementById(id);
  if (el) el.value = val;
}

function getRepairIconAndCleanName(rawName, categoryFallback) {
  const str = String(rawName || '').trim();
  const leadingEmojiMatch = str.match(/^([\p{Emoji_Presentation}\p{Extended_Pictographic}]\uFE0F?(?:\u200D[\p{Emoji_Presentation}\p{Extended_Pictographic}]\uFE0F?)*)\s+/u);
  let emoji = leadingEmojiMatch ? leadingEmojiMatch[1] : '';
  const cleanName = leadingEmojiMatch ? str.slice(leadingEmojiMatch[0].length).trim() : str;

  if (!emoji) {
    const lower = str.toLowerCase();
    if (lower.includes('pantalla') || lower.includes('módulo') || lower.includes('modulo') || lower.includes('display')) emoji = '📱';
    else if (lower.includes('batería') || lower.includes('bateria')) emoji = '🔋';
    else if (lower.includes('hdmi')) emoji = '📺';
    else if (lower.includes('carga') || lower.includes('pin') || lower.includes('puerto') || lower.includes('usb')) emoji = '🔌';
    else if (lower.includes('cámara') || lower.includes('camara') || lower.includes('lente')) emoji = '📷';
    else if (lower.includes('vidrio') || lower.includes('glass')) emoji = '💎';
    else if (lower.includes('tapa') || lower.includes('carcasa')) emoji = '🛡️';
    else if (lower.includes('drift') || lower.includes('stick') || lower.includes('analóg') || lower.includes('analog')) emoji = '🕹️';
    else if (lower.includes('gatillo') || lower.includes('botón') || lower.includes('boton') || lower.includes('flex') || lower.includes('gomita')) emoji = '🎮';
    else if (lower.includes('pasta') || lower.includes('metal líquido') || lower.includes('cooler') || lower.includes('ventilador')) emoji = '❄️';
    else if (lower.includes('limpieza') || lower.includes('mantenimiento') || lower.includes('service')) emoji = '🧼';
    else if (lower.includes('ssd') || lower.includes('disco') || lower.includes('ram') || lower.includes('memoria')) emoji = '💾';
    else if (lower.includes('windows') || lower.includes('formateo') || lower.includes('sistema') || lower.includes('software')) emoji = '💻';
    else if (lower.includes('fuente') || lower.includes('encendido') || lower.includes('placa')) emoji = '⚡';
    else if (categoryFallback === 'Consola') emoji = '🎮';
    else if (categoryFallback === 'Mando') emoji = '🕹️';
    else if (categoryFallback === 'Computadora') emoji = '💻';
    else emoji = '🔧';
  }

  return { emoji, cleanName: cleanName || str };
}

function parseRepairNumeric(val) {
  if (typeof val === 'number') return isNaN(val) ? NaN : val;
  if (!val) return NaN;
  let s = String(val).trim().replace(/\$/g, '').trim();
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
    s = s.replace(/,/g, '');
  }
  return parseFloat(s);
}

function parsePriceMeta(rawVal) {
  if (rawVal === undefined || rawVal === null) {
    return { isNumeric: false, isUsd: false, num: NaN, text: '' };
  }
  const s = String(rawVal).trim();
  const lower = s.toLowerCase();
  if (!s || lower.includes('consultar') || lower.includes('no realizamos') || lower.includes('confirmar')) {
    return { isNumeric: false, isUsd: false, num: NaN, text: s || 'Consultar' };
  }
  if (lower.includes('usd')) {
    const numPart = parseFloat(s.replace(/[^0-9.,]/g, '').replace(',', '.'));
    if (!isNaN(numPart) && numPart > 0) {
      return { isNumeric: true, isUsd: true, num: numPart, text: `${Math.round(numPart)} USD` };
    }
  }
  const cleanNum = parseRepairNumeric(s);
  if (!isNaN(cleanNum) && cleanNum > 0) {
    return { isNumeric: true, isUsd: false, num: cleanNum, text: '$' + Math.round(cleanNum).toLocaleString('es-AR') };
  }
  return { isNumeric: false, isUsd: false, num: NaN, text: s };
}

function reFormatPrice(val) {
  if (val === undefined || val === null) return '';
  if (typeof val === 'string') {
    const s = val.trim();
    if (s.toLowerCase().includes('consultar') || s.toLowerCase().includes('no realizamos')) return s;
    if (s.toLowerCase().includes('usd')) {
      const numPart = parseFloat(s.replace(/[^0-9.,]/g, '').replace(',', '.'));
      return isNaN(numPart) ? s : `${Math.round(numPart)} USD`;
    }
  }
  const num = parseRepairNumeric(val);
  if (isNaN(num)) {
    let s = String(val).trim();
    if (s.startsWith('$')) s = s.substring(1).trim();
    return s;
  }
  return '$' + Math.round(num).toLocaleString('es-AR');
}

function getSelectedWarrantyObj() {
  const list = getDynamicWarranties();
  return list.find(w => w.id === selectedWarrantyId) || list[1];
}

function getSelectedRepairObjs() {
  if (widgetCategory === 'Celular') {
    const allReps = getFullRepairsForModel(selectedModelObj);
    return selectedRepairIds
      .map(id => allReps.find(r => r.id === id))
      .filter(Boolean);
  } else if (widgetCategory === 'Consola') {
    const cObj = (PRECIOS_WIDGET.consolas || []).find(c => c.id === selectedConsoleId);
    if (cObj) {
      return selectedConsoleServiceIds
        .map(id => cObj.repairs.find(r => r.id === id))
        .filter(Boolean);
    }
  } else if (widgetCategory === 'Mando') {
    const mObj = (PRECIOS_WIDGET.joysticks || []).find(j => j.id === selectedMandoId);
    if (mObj) {
      return selectedMandoServiceIds
        .map(id => mObj.repairs.find(r => r.id === id))
        .filter(Boolean);
    }
  } else if (widgetCategory === 'Computadora') {
    const comps = PRECIOS_WIDGET.computadoras || [];
    return selectedCompServiceIds
      .map(id => comps.find(c => c.id === id))
      .filter(Boolean);
  }
  return [];
}

function getSelectedRepairObj() {
  const list = getSelectedRepairObjs();
  return list.length > 0 ? list[0] : null;
}

function getBaseRepairPrice() {
  const rep = getSelectedRepairObj();
  if (!rep) return null;
  return rep.price !== undefined && rep.price !== null && String(rep.price).trim() !== ''
    ? rep.price
    : (widgetCategory === 'Computadora' ? 'Consultar' : null);
}

function applyPercentToRawPrice(rawPrice, pct) {
  if (rawPrice === undefined || rawPrice === null) return '';
  const s = String(rawPrice).trim();
  const lower = s.toLowerCase();
  if (lower.includes('consultar') || s === '' || lower.includes('no realizamos')) {
    return s || 'Consultar';
  }

  const multiplier = Math.max(0, 1 + (Number(pct || 0) / 100));

  if (typeof rawPrice === 'number' && !isNaN(rawPrice)) {
    return reFormatPrice(Math.round(rawPrice * multiplier));
  }

  if (lower.includes('usd')) {
    const numPart = parseFloat(s.replace(/[^0-9.,]/g, '').replace(',', '.'));
    if (!isNaN(numPart)) {
      return `${Math.round(numPart * multiplier)} USD`;
    }
  }

  const cleanNum = parseRepairNumeric(s);
  if (!isNaN(cleanNum) && cleanNum > 0) {
    return reFormatPrice(Math.round(cleanNum * multiplier));
  }
  return s;
}

function computeWarrantyPriceDetails(rawPriceOrRepair, warrantyId) {
  if (rawPriceOrRepair === undefined || rawPriceOrRepair === null) {
    return {
      originalPrice: '',
      finalPrice: '',
      hasDiscount: false,
      discountPercent: 0,
      originalNum: NaN,
      finalNum: NaN,
      isUsd: false,
      isQuote: true
    };
  }

  let rawPrice = rawPriceOrRepair;
  let hasManualOverride = false;
  let itemDiscountPct = 0;

  if (typeof rawPriceOrRepair === 'object') {
    const rep = rawPriceOrRepair;

    const resolveTierDiscount = () => {
      let specific;
      if (warrantyId === 'basic') specific = rep.discountBasic;
      else if (warrantyId === 'estandar') specific = rep.discountEstandar;
      else if (warrantyId === 'ultra') specific = rep.discountUltra;

      if (specific !== undefined && specific !== null && String(specific).trim() !== '') {
        const dn = Number(specific);
        return (!isNaN(dn) && dn > 0) ? Math.min(95, dn) : 0;
      }
      const legacy = Number(rep.discountPercent);
      return (!isNaN(legacy) && legacy > 0) ? Math.min(95, legacy) : 0;
    };
    itemDiscountPct = resolveTierDiscount();

    if (warrantyId === 'basic' && rep.priceBasic !== undefined && rep.priceBasic !== null && String(rep.priceBasic).trim() !== '') {
      rawPrice = rep.priceBasic;
      hasManualOverride = true;
    } else if (warrantyId === 'ultra' && rep.priceUltra !== undefined && rep.priceUltra !== null && String(rep.priceUltra).trim() !== '') {
      rawPrice = rep.priceUltra;
      hasManualOverride = true;
    } else {
      rawPrice = rep.price;
    }
  }

  if (rawPrice === undefined || rawPrice === null) {
    return {
      originalPrice: '',
      finalPrice: '',
      hasDiscount: false,
      discountPercent: 0,
      originalNum: NaN,
      finalNum: NaN,
      isUsd: false,
      isQuote: true
    };
  }
  const s = String(rawPrice).trim();
  const lower = s.toLowerCase();
  if (lower.includes('consultar') || s === '' || lower.includes('no realizamos')) {
    const txt = s || 'Consultar';
    return {
      originalPrice: txt,
      finalPrice: txt,
      hasDiscount: false,
      discountPercent: 0,
      originalNum: NaN,
      finalNum: NaN,
      isUsd: false,
      isQuote: true
    };
  }

  let effectivePct = 0;
  if (!hasManualOverride) {
    const adj = getWarrantyAdjustments();
    effectivePct = Number(adj[warrantyId] ?? (warrantyId === 'basic' ? -20 : warrantyId === 'ultra' ? 30 : 0));
  }

  // Si un tier (estandar / ultra) tiene porcentaje global negativo en Admin, lo mostramos como descuento real sobre su precio normal
  let baseOriginalStr = applyPercentToRawPrice(rawPrice, effectivePct);
  let appliedDiscountPct = itemDiscountPct;

  if (itemDiscountPct === 0 && !hasManualOverride && effectivePct < 0 && warrantyId !== 'basic') {
    baseOriginalStr = applyPercentToRawPrice(rawPrice, 0);
    appliedDiscountPct = Math.min(95, Math.abs(effectivePct));
  }

  let finalPrice = applyPercentToRawPrice(rawPrice, effectivePct);
  if (itemDiscountPct > 0) {
    finalPrice = applyPercentToRawPrice(baseOriginalStr, -itemDiscountPct);
  }

  const origMeta = parsePriceMeta(baseOriginalStr);
  const finalMeta = parsePriceMeta(finalPrice);
  const hasDiscount = appliedDiscountPct > 0 && baseOriginalStr !== finalPrice;

  return {
    originalPrice: baseOriginalStr,
    finalPrice,
    hasDiscount,
    discountPercent: hasDiscount ? Math.round(appliedDiscountPct) : 0,
    originalNum: origMeta.num,
    finalNum: finalMeta.num,
    isUsd: finalMeta.isUsd || origMeta.isUsd,
    isQuote: !finalMeta.isNumeric
  };
}

function computeCombinedWarrantyDetails(repairObjs, warrantyId) {
  const list = Array.isArray(repairObjs) ? repairObjs : (repairObjs ? [repairObjs] : []);
  const items = list.map(rep => ({
    rep,
    details: computeWarrantyPriceDetails(rep, warrantyId)
  }));

  let origArs = 0;
  let afterTierArs = 0;
  let origUsd = 0;
  let afterTierUsd = 0;
  let quoteCount = 0;

  items.forEach(item => {
    const d = item.details;
    if (d.isQuote || isNaN(d.finalNum)) {
      quoteCount++;
    } else if (d.isUsd) {
      origUsd += !isNaN(d.originalNum) ? d.originalNum : d.finalNum;
      afterTierUsd += d.finalNum;
    } else {
      origArs += !isNaN(d.originalNum) ? d.originalNum : d.finalNum;
      afterTierArs += d.finalNum;
    }
  });

  const multiDiscountPct = getMultiRepairDiscountPercent(list.length);
  const multiFactor = Math.max(0, 1 - multiDiscountPct / 100);

  const finalArs = Math.round(afterTierArs * multiFactor);
  const finalUsd = Math.round(afterTierUsd * multiFactor);
  const multiSavingArs = Math.max(0, Math.round(afterTierArs - finalArs));
  const multiSavingUsd = Math.max(0, Math.round(afterTierUsd - finalUsd));

  const formatCombo = (arsVal, usdVal, hasPendingQuotes) => {
    const parts = [];
    if (usdVal > 0) parts.push(`${Math.round(usdVal)} USD`);
    if (arsVal > 0) parts.push('$' + Math.round(arsVal).toLocaleString('es-AR'));
    if (parts.length === 0) return 'Consultar';
    let str = parts.join(' + ');
    if (hasPendingQuotes) str += ' (+ a confirmar)';
    return str;
  };

  const hasNumeric = origArs > 0 || origUsd > 0;
  const hasQuoteItems = quoteCount > 0;
  const isAllQuotes = !hasNumeric && hasQuoteItems;

  const originalCombo = isAllQuotes ? 'Consultar' : formatCombo(origArs, origUsd, false);
  const finalCombo = isAllQuotes ? 'Consultar' : formatCombo(finalArs, finalUsd, hasQuoteItems);

  const hadTierDiscount = items.some(it => it.details.hasDiscount);
  const hasDiscount = !isAllQuotes && (multiDiscountPct > 0 || hadTierDiscount) && (origArs > finalArs || origUsd > finalUsd);

  let effectiveDiscountPct = 0;
  if (hasDiscount) {
    const totalOrigEquiv = origArs + origUsd;
    const totalFinEquiv = finalArs + finalUsd;
    if (origArs > 0 && origUsd === 0) {
      effectiveDiscountPct = Math.round((1 - finalArs / origArs) * 100);
    } else if (origUsd > 0 && origArs === 0) {
      effectiveDiscountPct = Math.round((1 - finalUsd / origUsd) * 100);
    } else if (totalOrigEquiv > 0) {
      effectiveDiscountPct = Math.round((1 - totalFinEquiv / totalOrigEquiv) * 100);
    }
    if (!hadTierDiscount && multiDiscountPct > 0) {
      effectiveDiscountPct = multiDiscountPct;
    } else if (!multiDiscountPct && list.length === 1 && items[0].details.discountPercent > 0) {
      effectiveDiscountPct = items[0].details.discountPercent;
    }
  }

  let multiSavingText = '';
  if (multiDiscountPct > 0 && (multiSavingArs > 0 || multiSavingUsd > 0)) {
    const sp = [];
    if (multiSavingUsd > 0) sp.push(`-${multiSavingUsd} USD`);
    if (multiSavingArs > 0) sp.push(`-$${multiSavingArs.toLocaleString('es-AR')}`);
    multiSavingText = sp.join(' / ');
  }

  return {
    items,
    isAllQuotes,
    hasQuoteItems,
    originalPrice: originalCombo,
    finalPrice: finalCombo,
    hasDiscount,
    discountPercent: Math.max(0, Math.min(95, effectiveDiscountPct)),
    multiDiscountPct,
    multiSavingText
  };
}

function computeWarrantyPrice(rawPriceOrRepair, warrantyId) {
  return computeWarrantyPriceDetails(rawPriceOrRepair, warrantyId).finalPrice;
}

function renderWarrantyCards() {
  const container = document.getElementById('widget-garantias-grid');
  if (!container) return;
  const repairObjs = getSelectedRepairObjs();
  if (repairObjs.length === 0) return;

  const ultraGiftText = getResolvedUltraGiftText(repairObjs);

  container.innerHTML = '';
  getDynamicWarranties().forEach(w => {
    const isAct = w.id === selectedWarrantyId;
    const combo = computeCombinedWarrantyDetails(repairObjs, w.id);
    const finalPriceStr = combo.finalPrice;
    const resolvedDuration = getResolvedWarrantyDuration(repairObjs, w);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `re-garantia-btn ${isAct ? 'active' : ''}`;
    card.setAttribute('aria-pressed', isAct ? 'true' : 'false');
    card.onclick = () => selectWarranty(w.id);

    let priceTagHtml = '';
    if (!combo.isAllQuotes && finalPriceStr && finalPriceStr !== 'Consultar' && finalPriceStr !== 'NO REALIZAMOS') {
      const oldRowHtml = combo.hasDiscount
        ? `<div class="re-garantia-price-top">
            <span class="re-garantia-price-old">${escapeWidgetHtml(combo.originalPrice)}</span>
            ${combo.discountPercent > 0 ? `<span class="re-garantia-discount-badge">-${combo.discountPercent}%</span>` : ''}
          </div>`
        : '';
      priceTagHtml = `<div class="re-garantia-price-line${combo.hasDiscount ? ' has-discount' : ''}">
        ${oldRowHtml}
        <span class="re-garantia-price-val">${escapeWidgetHtml(finalPriceStr)}</span>
      </div>`;
    } else {
      priceTagHtml = `<div class="re-garantia-price-line">
        <span class="re-garantia-price-val re-garantia-price-quote">A confirmar</span>
      </div>`;
    }

    const giftHtml = (w.id === 'ultra' && ultraGiftText)
      ? `<div class="re-garantia-gift-note">${escapeWidgetHtml(ultraGiftText)}</div>`
      : '';

    card.innerHTML = `
      <div class="re-garantia-header">
        <div class="re-garantia-title-group">
          <span class="re-garantia-title">${escapeWidgetHtml(w.name)}</span>
          <span class="re-garantia-sub">${escapeWidgetHtml(resolvedDuration)}</span>
        </div>
      </div>
      ${giftHtml}
      ${priceTagHtml}
    `;
    container.appendChild(card);
  });
}

function selectWarranty(wId) {
  selectedWarrantyId = wId;
  renderWarrantyCards();
  calculateAndShowWidgetBudget();
  updateSelectionTracker();
}

function focusWarrantySection() {
  const el = document.getElementById('wrapper-garantia-selection');
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function selectWidgetCategory(cat) {
  widgetCategory = cat;

  safeSetStyle('wrapper-category-selection', 'display', 'none');

  safeSetStyle('section-celular', 'display', cat === 'Celular' ? 'flex' : 'none');
  safeSetStyle('section-consola', 'display', cat === 'Consola' ? 'flex' : 'none');
  safeSetStyle('section-mando', 'display', cat === 'Mando' ? 'flex' : 'none');
  safeSetStyle('section-computadora', 'display', cat === 'Computadora' ? 'flex' : 'none');

  clearSelections();
  hideBudgetBox();

  if (cat === 'Celular') {
    safeSetStyle('wrapper-brand-selection', 'display', 'block');
    populateBrands();
  } else if (cat === 'Consola') {
    safeSetStyle('wrapper-console-selection', 'display', 'block');
    populateConsoles();
  } else if (cat === 'Mando') {
    safeSetStyle('wrapper-mando-selection', 'display', 'block');
    populateMandos();
  } else if (cat === 'Computadora') {
    safeSetStyle('wrapper-comp-services', 'display', 'block');
    populateComputadoras();
  }

  updateSelectionTracker();
}

function changeCategory() {
  widgetCategory = null;
  clearSelections();
  hideBudgetBox();

  safeSetStyle('wrapper-category-selection', 'display', 'block');
  safeSetStyle('section-celular', 'display', 'none');
  safeSetStyle('section-consola', 'display', 'none');
  safeSetStyle('section-mando', 'display', 'none');
  safeSetStyle('section-computadora', 'display', 'none');

  ['celular', 'consola', 'mando', 'computadora'].forEach(c => {
    const btn = document.getElementById('cat-btn-' + c);
    if (btn) btn.classList.remove('active');
  });

  updateSelectionTracker();
}

function updateSelectionTracker() {
  const bar = document.getElementById('selection-history-bar');
  const container = document.getElementById('re-selection-pills-container');
  if (!bar || !container) return;

  if (!widgetCategory) {
    bar.style.display = 'none';
    return;
  }

  const catIcons = {
    'Celular': '📱',
    'Consola': '📺',
    'Mando': '🕹️',
    'Computadora': '💻'
  };

  const arrow = `<span style="color:#94a3b8;font-size:12px;font-weight:900;margin:0 2px;">›</span>`;
  let pillsHtml = '<span style="font-size:10px;font-weight:800;text-transform:uppercase;color:#64748b;letter-spacing:0.04em;">Tu Selección:</span>';

  pillsHtml += `<button type="button" onclick="changeCategory()" title="Cambiar categoría" style="display:inline-flex;align-items:center;gap:6px;background:#ffffff;color:#0f172a;border:1px solid #cbd5e1;padding:4px 10px;border-radius:20px;font-size:11px;font-weight:700;cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,0.05);transition:all 0.15s;">
    <span>${catIcons[widgetCategory] || '⚙️'} ${escapeWidgetHtml(widgetCategory)}</span>
    <span style="font-size:10px;color:#94a3b8;font-weight:900;">✕</span>
  </button>`;

  if (widgetCategory === 'Celular') {
    if (selectedBrand) {
      pillsHtml += arrow;
      pillsHtml += `<button type="button" onclick="changeBrand()" title="Cambiar marca" style="display:inline-flex;align-items:center;gap:6px;background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;padding:4px 10px;border-radius:20px;font-size:11px;font-weight:700;cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,0.05);transition:all 0.15s;">
        <span>🏷️ ${escapeWidgetHtml(selectedBrand)}</span>
        <span style="font-size:10px;color:#3b82f6;font-weight:900;">✕</span>
      </button>`;
    }
    if (selectedModelObj) {
      pillsHtml += arrow;
      const modelDisplayName = selectedModelObj.isCustom
        ? `${selectedModelObj.customBrand || ''} ${selectedModelObj.name || ''}`.trim()
        : selectedModelObj.name;
      const changeAction = selectedModelObj.isCustom ? 'editCustomPhone()' : 'changeModel()';
      pillsHtml += `<button type="button" onclick="${changeAction}" title="Cambiar modelo" style="display:inline-flex;align-items:center;gap:6px;background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;padding:4px 10px;border-radius:20px;font-size:11px;font-weight:700;cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,0.05);transition:all 0.15s;">
        <span>📱 ${escapeWidgetHtml(modelDisplayName)}</span>
        <span style="font-size:10px;color:#3b82f6;font-weight:900;">✕</span>
      </button>`;
    }
  } else if (widgetCategory === 'Consola' && selectedConsoleId) {
    const cObj = (PRECIOS_WIDGET.consolas || []).find(c => c.id === selectedConsoleId);
    if (cObj) {
      pillsHtml += arrow;
      pillsHtml += `<button type="button" onclick="changeConsole()" title="Cambiar consola" style="display:inline-flex;align-items:center;gap:6px;background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;padding:4px 10px;border-radius:20px;font-size:11px;font-weight:700;cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,0.05);transition:all 0.15s;">
        <span>📺 ${escapeWidgetHtml(cObj.name)}</span>
        <span style="font-size:10px;color:#3b82f6;font-weight:900;">✕</span>
      </button>`;
    }
  } else if (widgetCategory === 'Mando' && selectedMandoId) {
    const mObj = (PRECIOS_WIDGET.joysticks || []).find(j => j.id === selectedMandoId);
    if (mObj) {
      pillsHtml += arrow;
      pillsHtml += `<button type="button" onclick="changeMando()" title="Cambiar mando" style="display:inline-flex;align-items:center;gap:6px;background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;padding:4px 10px;border-radius:20px;font-size:11px;font-weight:700;cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,0.05);transition:all 0.15s;">
        <span>🕹️ ${escapeWidgetHtml(mObj.name)}</span>
        <span style="font-size:10px;color:#3b82f6;font-weight:900;">✕</span>
      </button>`;
    }
  }

  const selectedReps = getSelectedRepairObjs();
  if (selectedReps.length > 0) {
    pillsHtml += arrow;
    selectedReps.forEach(rep => {
      const iconMeta = getRepairIconAndCleanName(rep.name, widgetCategory);
      const clickHandler = widgetCategory === 'Celular'
        ? `selectPhoneRepair('${escapeWidgetHtml(rep.id)}')`
        : widgetCategory === 'Consola'
          ? `selectConsoleService('${escapeWidgetHtml(rep.id)}')`
          : widgetCategory === 'Mando'
            ? `selectMandoService('${escapeWidgetHtml(rep.id)}')`
            : `selectCompService('${escapeWidgetHtml(rep.id)}')`;
      pillsHtml += `<button type="button" onclick="${clickHandler}" title="Quitar reparación" style="display:inline-flex;align-items:center;gap:5px;background:#f0fdf4;color:#15803d;border:1px solid #bbf7d0;padding:4px 9px;border-radius:20px;font-size:11px;font-weight:700;cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,0.05);transition:all 0.15s;">
        <span>${iconMeta.emoji} ${escapeWidgetHtml(iconMeta.cleanName)}</span>
        <span style="font-size:10px;color:#22c55e;font-weight:900;">✕</span>
      </button>`;
    });

    const wObj = getSelectedWarrantyObj();
    const resolvedDuration = getResolvedWarrantyDuration(selectedReps, wObj);
    const warrantyPillLabel = wObj.id === 'basic'
      ? (selectedReps.length === 1 && selectedReps[0]?.timeBasic && String(selectedReps[0].timeBasic).trim() ? `⚡ ${resolvedDuration}` : `⚡ ${wObj.name}`)
      : `🛡️ ${wObj.name} (${resolvedDuration})`;
    pillsHtml += arrow;
    pillsHtml += `<button type="button" onclick="focusWarrantySection()" title="Cambiar garantía" style="display:inline-flex;align-items:center;gap:6px;background:#fef3c7;color:#92400e;border:1px solid #fde68a;padding:4px 10px;border-radius:20px;font-size:11px;font-weight:700;cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,0.05);transition:all 0.15s;">
      <span>${escapeWidgetHtml(warrantyPillLabel)}</span>
      <span style="font-size:10px;color:#d97706;font-weight:900;">✎</span>
    </button>`;
  }

  container.innerHTML = pillsHtml;
  bar.style.display = 'flex';
}

function clearSelections() {
  selectedBrand = '';
  selectedModelObj = null;
  selectedRepairId = '';
  selectedRepairIds = [];
  selectedConsoleId = '';
  selectedConsoleServiceId = '';
  selectedConsoleServiceIds = [];
  selectedMandoId = '';
  selectedMandoServiceId = '';
  selectedMandoServiceIds = [];
  selectedCompServiceId = '';
  selectedCompServiceIds = [];
  selectedWarrantyId = 'estandar';

  safeSetValue('widget-model-search', '');
  safeSetValue('custom-brand', '');
  safeSetValue('custom-model', '');

  safeSetStyle('wrapper-brand-selection', 'display', 'block');
  safeSetStyle('re-brand-selected-badge', 'display', 'none');
  safeSetStyle('widget-brands-grid', 'display', 'grid');
  safeSetStyle('wrapper-dropdown-modelo', 'display', 'none');
  safeSetStyle('wrapper-custom-celular', 'display', 'none');
  safeSetStyle('re-custom-phone-selected-badge', 'display', 'none');
  safeSetStyle('re-custom-inputs-box', 'display', 'block');
  safeSetStyle('re-phone-repair-selected-badge', 'display', 'none');
  safeSetStyle('widget-phone-repairs-grid', 'display', 'grid');
  safeSetStyle('wrapper-phone-repairs-section', 'display', 'none');

  safeSetStyle('wrapper-console-selection', 'display', 'block');
  safeSetStyle('re-console-service-selected-badge', 'display', 'none');
  safeSetStyle('console-services-list', 'display', 'grid');
  safeSetStyle('wrapper-console-services', 'display', 'none');

  safeSetStyle('wrapper-mando-selection', 'display', 'block');
  safeSetStyle('re-mando-service-selected-badge', 'display', 'none');
  safeSetStyle('controller-services-list', 'display', 'grid');
  safeSetStyle('wrapper-controller-services', 'display', 'none');

  safeSetStyle('re-comp-service-selected-badge', 'display', 'none');
  safeSetStyle('pc-services-grid', 'display', 'grid');
  safeSetStyle('wrapper-comp-services', 'display', 'block');

  hideBudgetBox();
  updateSelectionTracker();
}

function isTermsAccepted() {
  const chk = document.getElementById('re-terms-checkbox');
  return chk ? chk.checked : false;
}

function handleTermsConsentChange() {
  const chk = document.getElementById('re-terms-checkbox');
  const btn = document.getElementById('btn-submit-widget');
  const warn = document.getElementById('re-terms-warning');
  const box = document.getElementById('re-terms-box');
  const accepted = chk ? chk.checked : true;

  if (warn && accepted) {
    warn.style.display = 'none';
  }

  if (box) {
    if (accepted) {
      box.classList.add('is-accepted');
      box.classList.remove('re-terms-attention-alert');
    } else {
      box.classList.remove('is-accepted');
    }
  }

  if (btn) {
    if (accepted) {
      btn.classList.remove('is-disabled');
      btn.removeAttribute('aria-disabled');
    } else {
      btn.classList.add('is-disabled');
      btn.setAttribute('aria-disabled', 'true');
    }
  }
}

function triggerTermsAttention() {
  const box = document.getElementById('re-terms-box');
  const warn = document.getElementById('re-terms-warning');
  const chk = document.getElementById('re-terms-checkbox');

  if (warn) {
    warn.style.display = 'block';
  }

  if (box) {
    box.classList.remove('re-terms-attention-alert');
    void box.offsetWidth;
    box.classList.add('re-terms-attention-alert');
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => {
      if (box) box.classList.remove('re-terms-attention-alert');
    }, 1500);
  }

  if (chk) {
    chk.focus();
  }
}

function toggleTermsCheckbox(event) {
  if (!event) return;
  if (event.target.closest && event.target.closest('.re-terms-link')) {
    return;
  }
  if (event.target.id === 're-terms-checkbox') {
    handleTermsConsentChange();
    return;
  }
}

function hideBudgetBox() {
  safeSetStyle('budget-summary-box', 'display', 'none');
  safeSetStyle('wrapper-garantia-selection', 'display', 'none');
  const chk = document.getElementById('re-terms-checkbox');
  if (chk) chk.checked = true;
  handleTermsConsentChange();
}

function populateBrands() {
  const grid = document.getElementById('widget-brands-grid');
  if (!grid || typeof PRECIOS_WIDGET === 'undefined' || !PRECIOS_WIDGET || !Array.isArray(PRECIOS_WIDGET.celulares)) return;
  grid.innerHTML = '';

  PRECIOS_WIDGET.celulares.forEach(b => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = b.brand === selectedBrand ? 're-option-btn active' : 're-option-btn';
    btn.innerText = b.brand;
    btn.onclick = () => selectBrand(b.brand);
    grid.appendChild(btn);
  });
}

function selectBrand(brand) {
  selectedBrand = brand;
  selectedModelObj = null;
  selectedRepairId = '';
  selectedRepairIds = [];
  safeSetValue('widget-model-search', '');
  hideBudgetBox();

  safeSetText('re-selected-brand-name', brand);
  safeSetStyle('wrapper-brand-selection', 'display', 'none');

  if (brand === 'Otros') {
    safeSetStyle('wrapper-dropdown-modelo', 'display', 'none');
    safeSetStyle('wrapper-custom-celular', 'display', 'block');
    safeSetStyle('re-custom-phone-selected-badge', 'display', 'none');
    safeSetStyle('re-custom-inputs-box', 'display', 'block');
    safeSetStyle('wrapper-phone-repairs-section', 'display', 'none');
    setTimeout(() => {
      const inp = document.getElementById('custom-brand');
      if (inp) inp.focus();
    }, 50);
  } else {
    safeSetStyle('wrapper-dropdown-modelo', 'display', 'block');
    safeSetStyle('re-model-bar-search', 'display', 'none');
    safeSetStyle('re-model-bar-normal', 'display', 'flex');
    safeSetText('re-model-trigger-label', 'Elegir modelo de la lista...');
    safeSetStyle('wrapper-custom-celular', 'display', 'none');
    safeSetStyle('wrapper-phone-repairs-section', 'display', 'none');
    filterModels();
  }
  updateSelectionTracker();
}

function changeBrand() {
  selectedBrand = '';
  selectedModelObj = null;
  selectedRepairId = '';
  selectedRepairIds = [];
  safeSetValue('widget-model-search', '');
  safeSetText('re-model-trigger-label', 'Elegir modelo de la lista...');
  safeSetStyle('re-model-bar-search', 'display', 'none');
  safeSetStyle('re-model-bar-normal', 'display', 'flex');
  safeSetValue('custom-brand', '');
  safeSetValue('custom-model', '');
  hideBudgetBox();

  safeSetStyle('wrapper-brand-selection', 'display', 'block');
  safeSetStyle('re-brand-selected-badge', 'display', 'none');
  safeSetStyle('widget-brands-grid', 'display', 'grid');
  safeSetStyle('wrapper-dropdown-modelo', 'display', 'none');
  safeSetStyle('wrapper-custom-celular', 'display', 'none');
  safeSetStyle('re-custom-phone-selected-badge', 'display', 'none');
  safeSetStyle('re-custom-inputs-box', 'display', 'block');
  safeSetStyle('wrapper-phone-repairs-section', 'display', 'none');

  populateBrands();
  updateSelectionTracker();
}

function activateModelSearchMode() {
  safeSetStyle('re-model-bar-normal', 'display', 'none');
  safeSetStyle('re-model-bar-search', 'display', 'flex');
  const input = document.getElementById('widget-model-search');
  if (input) {
    input.value = '';
    setTimeout(() => {
      input.focus();
    }, 40);
  }
  showModelDropdown(true);
}

function deactivateModelSearchMode() {
  safeSetValue('widget-model-search', '');
  safeSetStyle('re-model-bar-search', 'display', 'none');
  safeSetStyle('re-model-bar-normal', 'display', 'flex');
  showModelDropdown(false);
}

function filterModels() {
  const input = document.getElementById('widget-model-search');
  const q = input ? input.value.toLowerCase().trim() : '';
  const dropdown = document.getElementById('widget-model-dropdown');
  if (!dropdown) return;
  dropdown.innerHTML = '';

  const brandObj = PRECIOS_WIDGET.celulares.find(c => c.brand === selectedBrand);
  if (!brandObj) return;

  const filtered = brandObj.models.filter(m => m.name.toLowerCase().includes(q));
  if (filtered.length > 0) {
    filtered.forEach(m => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 're-dropdown-item';
      btn.innerHTML = `<span>${escapeWidgetHtml(m.name)}</span><span class="re-badge-editable">DISPONIBLE</span>`;
      btn.onclick = () => selectModel(m);
      dropdown.appendChild(btn);
    });
    dropdown.style.display = 'block';
  } else {
    dropdown.innerHTML = '<div class="re-dropdown-empty">No encontramos ese modelo. Podés seleccionar "Otros" para cotizarlo personalizado.</div>';
    dropdown.style.display = 'block';
  }
}

function showModelDropdown(show) {
  const dd = document.getElementById('widget-model-dropdown');
  const arrow = document.getElementById('re-model-trigger-arrow');
  if (show) {
    filterModels();
    if (arrow) arrow.innerText = '▲';
  } else {
    if (dd) dd.style.display = 'none';
    if (arrow) arrow.innerText = '▼';
  }
}

function toggleModelDropdown() {
  const dd = document.getElementById('widget-model-dropdown');
  if (dd && dd.style.display === 'block') {
    showModelDropdown(false);
  } else {
    showModelDropdown(true);
  }
}

function selectModel(modelObj) {
  selectedModelObj = modelObj;
  safeSetValue('widget-model-search', modelObj.name);
  safeSetText('re-model-trigger-label', modelObj.name);
  showModelDropdown(false);
  safeSetStyle('re-model-bar-search', 'display', 'none');
  safeSetStyle('re-model-bar-normal', 'display', 'flex');
  safeSetStyle('wrapper-dropdown-modelo', 'display', 'none');

  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    document.activeElement.blur();
  }

  selectedRepairId = '';
  selectedRepairIds = [];
  hideBudgetBox();
  safeSetStyle('re-phone-repair-selected-badge', 'display', 'none');
  safeSetStyle('widget-phone-repairs-grid', 'display', 'grid');
  safeSetStyle('wrapper-phone-repairs-section', 'display', 'block');
  populatePhoneRepairs();
  updateSelectionTracker();
}

function changeModel() {
  selectedModelObj = null;
  selectedRepairId = '';
  selectedRepairIds = [];
  safeSetValue('widget-model-search', '');
  safeSetText('re-model-trigger-label', 'Elegir modelo de la lista...');
  safeSetStyle('re-model-bar-search', 'display', 'none');
  safeSetStyle('re-model-bar-normal', 'display', 'flex');
  hideBudgetBox();
  safeSetStyle('re-phone-repair-selected-badge', 'display', 'none');
  safeSetStyle('widget-phone-repairs-grid', 'display', 'grid');
  safeSetStyle('wrapper-dropdown-modelo', 'display', 'block');
  safeSetStyle('wrapper-phone-repairs-section', 'display', 'none');
  showModelDropdown(true);
  updateSelectionTracker();
}

function customInputChanged() {
  if (selectedModelObj && selectedModelObj.isCustom) {
    const brandVal = (document.getElementById('custom-brand')?.value || '').trim();
    const modelVal = (document.getElementById('custom-model')?.value || '').trim();
    selectedModelObj.customBrand = brandVal || 'Otra marca';
    selectedModelObj.name = modelVal || 'Modelo a consultar';
  }
}

function advanceCustomPhone() {
  const brandVal = (document.getElementById('custom-brand')?.value || '').trim();
  const modelVal = (document.getElementById('custom-model')?.value || '').trim();

  if (!brandVal && !modelVal) {
    const brandInput = document.getElementById('custom-brand');
    if (brandInput) {
      brandInput.focus();
      brandInput.placeholder = 'Ingresá la marca de tu celular';
      brandInput.style.borderColor = '#ef4444';
      setTimeout(() => {
        brandInput.style.borderColor = '';
        brandInput.placeholder = 'Ej: Xiaomi, LG, Realme, etc.';
      }, 2000);
    }
    return;
  }

  selectedModelObj = {
    name: modelVal || 'Modelo a consultar',
    customBrand: brandVal || 'Otra marca',
    isCustom: true
  };

  const displayName = `${brandVal || 'Otra marca'} ${modelVal ? '- ' + modelVal : ''}`;
  safeSetText('re-custom-selected-title', displayName);
  safeSetStyle('re-custom-phone-selected-badge', 'display', 'flex');
  safeSetStyle('re-custom-inputs-box', 'display', 'none');

  safeSetStyle('wrapper-phone-repairs-section', 'display', 'block');
  safeSetStyle('widget-phone-repairs-grid', 'display', 'grid');
  safeSetStyle('re-phone-repair-selected-badge', 'display', 'none');
  populatePhoneRepairs();
  updateSelectionTracker();

  const repSec = document.getElementById('wrapper-phone-repairs-section');
  if (repSec) {
    repSec.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function editCustomPhone() {
  selectedModelObj = null;
  selectedRepairId = '';
  selectedRepairIds = [];
  hideBudgetBox();
  safeSetStyle('re-custom-phone-selected-badge', 'display', 'none');
  safeSetStyle('re-custom-inputs-box', 'display', 'block');
  safeSetStyle('wrapper-phone-repairs-section', 'display', 'none');
  updateSelectionTracker();
  const brandInput = document.getElementById('custom-brand');
  if (brandInput) brandInput.focus();
}

function getFullRepairsForModel(modelObj) {
  if (!modelObj || modelObj.isCustom) {
    return [
      { id: 'screen', name: '📱 Pantalla / Módulo', price: 'Consultar', note: 'Cotización personalizada en laboratorio' },
      { id: 'battery', name: '🔋 Batería / Autonomía', price: 'Consultar', note: 'Reemplazo de batería testeada' },
      { id: 'port', name: '🔌 Pin / Puerto de Carga', price: 'Consultar', note: 'Reparación o cambio de conector' },
      { id: 'camera', name: '📸 Cámaras Frontal / Trasera', price: 'Consultar', note: 'Módulos y lentes testeados' },
      { id: 'back', name: '🛡️ Tapa Trasera / Carcasa', price: 'Consultar', note: 'Reemplazo estético' },
      { id: 'glass', name: '💎 Cambio de Vidrio / Glass', price: 'Consultar', note: 'Conserva el display original' },
      { id: 'no_desb', name: '🔓 Desbloqueo (Google / iCloud / PIN)', price: 'NO REALIZAMOS', note: 'NO REALIZAMOS ESTE SERVICIO', isUnavailable: true },
      { id: 'no_lib', name: '📶 Liberación de Banda', price: 'NO REALIZAMOS', note: 'NO REALIZAMOS ESTE SERVICIO', isUnavailable: true }
    ];
  }
  return modelObj.repairs || [];
}

function buildCompactRepairCardInner(item, isSelected, categoryName) {
  const iconMeta = getRepairIconAndCleanName(item.name, categoryName);
  const priceStr = computeWarrantyPrice(item, selectedWarrantyId) || computeWarrantyPrice(item, 'estandar') || 'Consultar';
  const isQuotePrice = !priceStr || priceStr === 'Consultar' || priceStr === 'A confirmar';
  return `
    ${isSelected ? '<span class="re-card-check" aria-hidden="true">✓</span>' : ''}
    <div class="re-repair-icon-bg" aria-hidden="true">${iconMeta.emoji}</div>
    <div class="re-repair-card-meta">
      <span class="re-repair-btn-text">${escapeWidgetHtml(iconMeta.cleanName)}</span>
      ${!isQuotePrice ? `<span class="re-repair-mini-price">${escapeWidgetHtml(priceStr)}</span>` : ''}
    </div>
  `;
}

function populatePhoneRepairs() {
  const grid = document.getElementById('widget-phone-repairs-grid');
  if (!grid) return;
  grid.innerHTML = '';

  const reps = getFullRepairsForModel(selectedModelObj);
  reps.forEach(rep => {
    const btn = document.createElement('button');
    btn.type = 'button';

    if (rep.isUnavailable || rep.price === 'NO REALIZAMOS') {
      const iconMeta = getRepairIconAndCleanName(rep.name, 'Celular');
      btn.className = 're-repair-btn is-unavailable';
      btn.disabled = true;
      btn.innerHTML = `<div class="re-repair-icon-bg is-unavailable" aria-hidden="true">🚫</div>
        <div class="re-repair-card-meta">
          <span class="re-repair-btn-text" style="color:#991b1b;">${escapeWidgetHtml(iconMeta.cleanName)}</span>
          <span class="re-repair-unavail-pill">${escapeWidgetHtml(rep.note || 'NO REALIZAMOS')}</span>
        </div>`;
    } else {
      const isSel = selectedRepairIds.includes(rep.id);
      btn.className = isSel ? 're-repair-btn active' : 're-repair-btn';
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      btn.innerHTML = buildCompactRepairCardInner(rep, isSel, 'Celular');
      btn.onclick = () => selectPhoneRepair(rep.id);
    }
    grid.appendChild(btn);
  });
}

function selectPhoneRepair(repairId) {
  const idx = selectedRepairIds.indexOf(repairId);
  if (idx >= 0) {
    selectedRepairIds.splice(idx, 1);
  } else {
    selectedRepairIds.push(repairId);
  }
  selectedRepairId = selectedRepairIds[0] || '';

  safeSetStyle('re-phone-repair-selected-badge', 'display', 'none');
  safeSetStyle('widget-phone-repairs-grid', 'display', 'grid');
  safeSetStyle('wrapper-phone-repairs-section', 'display', 'block');

  populatePhoneRepairs();

  if (selectedRepairIds.length > 0) {
    safeSetStyle('wrapper-garantia-selection', 'display', 'block');
    renderWarrantyCards();
    calculateAndShowWidgetBudget();
  } else {
    hideBudgetBox();
  }
  updateSelectionTracker();
}

function changePhoneRepair() {
  selectedRepairId = '';
  selectedRepairIds = [];
  hideBudgetBox();
  safeSetStyle('re-phone-repair-selected-badge', 'display', 'none');
  safeSetStyle('widget-phone-repairs-grid', 'display', 'grid');
  safeSetStyle('wrapper-phone-repairs-section', 'display', 'block');
  populatePhoneRepairs();
  updateSelectionTracker();
}

// Consolas
function populateConsoles() {
  const grid = document.getElementById('widget-consoles-grid');
  if (!grid) return;
  grid.innerHTML = '';

  (PRECIOS_WIDGET.consolas || []).forEach(con => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = con.id === selectedConsoleId ? 're-option-btn active' : 're-option-btn';
    btn.innerText = con.name;
    btn.onclick = () => selectConsole(con.id);
    grid.appendChild(btn);
  });
}

function selectConsole(cId) {
  selectedConsoleId = cId;
  selectedConsoleServiceId = '';
  selectedConsoleServiceIds = [];
  hideBudgetBox();
  safeSetStyle('wrapper-console-selection', 'display', 'none');
  safeSetStyle('re-console-service-selected-badge', 'display', 'none');
  safeSetStyle('console-services-list', 'display', 'grid');
  safeSetStyle('wrapper-console-services', 'display', 'block');
  populateConsoleServices();
  updateSelectionTracker();
}

function changeConsole() {
  selectedConsoleId = '';
  selectedConsoleServiceId = '';
  selectedConsoleServiceIds = [];
  hideBudgetBox();
  safeSetStyle('wrapper-console-selection', 'display', 'block');
  safeSetStyle('re-console-service-selected-badge', 'display', 'none');
  safeSetStyle('console-services-list', 'display', 'none');
  safeSetStyle('wrapper-console-services', 'display', 'none');
  populateConsoles();
  updateSelectionTracker();
}

function populateConsoleServices() {
  const grid = document.getElementById('console-services-list');
  if (!grid) return;
  grid.innerHTML = '';
  const cObj = (PRECIOS_WIDGET.consolas || []).find(c => c.id === selectedConsoleId);
  if (!cObj) return;

  cObj.repairs.forEach(serv => {
    const btn = document.createElement('button');
    btn.type = 'button';
    const isSel = selectedConsoleServiceIds.includes(serv.id);
    btn.className = isSel ? 're-repair-btn active' : 're-repair-btn';
    btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
    btn.innerHTML = buildCompactRepairCardInner(serv, isSel, 'Consola');
    btn.onclick = () => selectConsoleService(serv.id);
    grid.appendChild(btn);
  });
}

function selectConsoleService(sId) {
  const idx = selectedConsoleServiceIds.indexOf(sId);
  if (idx >= 0) {
    selectedConsoleServiceIds.splice(idx, 1);
  } else {
    selectedConsoleServiceIds.push(sId);
  }
  selectedConsoleServiceId = selectedConsoleServiceIds[0] || '';

  safeSetStyle('re-console-service-selected-badge', 'display', 'none');
  safeSetStyle('console-services-list', 'display', 'grid');
  safeSetStyle('wrapper-console-services', 'display', 'block');

  populateConsoleServices();

  if (selectedConsoleServiceIds.length > 0) {
    safeSetStyle('wrapper-garantia-selection', 'display', 'block');
    renderWarrantyCards();
    calculateAndShowWidgetBudget();
  } else {
    hideBudgetBox();
  }
  updateSelectionTracker();
}

function changeConsoleService() {
  selectedConsoleServiceId = '';
  selectedConsoleServiceIds = [];
  hideBudgetBox();
  safeSetStyle('re-console-service-selected-badge', 'display', 'none');
  safeSetStyle('console-services-list', 'display', 'grid');
  safeSetStyle('wrapper-console-services', 'display', 'block');
  populateConsoleServices();
  updateSelectionTracker();
}

// Mandos
function populateMandos() {
  const grid = document.getElementById('widget-controllers-grid');
  if (!grid) return;
  grid.innerHTML = '';

  (PRECIOS_WIDGET.joysticks || []).forEach(j => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = j.id === selectedMandoId ? 're-option-btn active' : 're-option-btn';
    btn.innerText = j.name;
    btn.onclick = () => selectMando(j.id);
    grid.appendChild(btn);
  });
}

function selectMando(mId) {
  selectedMandoId = mId;
  selectedMandoServiceId = '';
  selectedMandoServiceIds = [];
  hideBudgetBox();
  safeSetStyle('wrapper-mando-selection', 'display', 'none');
  safeSetStyle('re-mando-service-selected-badge', 'display', 'none');
  safeSetStyle('controller-services-list', 'display', 'grid');
  safeSetStyle('wrapper-controller-services', 'display', 'block');
  populateMandoServices();
  updateSelectionTracker();
}

function changeMando() {
  selectedMandoId = '';
  selectedMandoServiceId = '';
  selectedMandoServiceIds = [];
  hideBudgetBox();
  safeSetStyle('wrapper-mando-selection', 'display', 'block');
  safeSetStyle('re-mando-service-selected-badge', 'display', 'none');
  safeSetStyle('controller-services-list', 'display', 'none');
  safeSetStyle('wrapper-controller-services', 'display', 'none');
  populateMandos();
  updateSelectionTracker();
}

function populateMandoServices() {
  const grid = document.getElementById('controller-services-list');
  if (!grid) return;
  grid.innerHTML = '';
  const mObj = (PRECIOS_WIDGET.joysticks || []).find(j => j.id === selectedMandoId);
  if (!mObj) return;

  mObj.repairs.forEach(serv => {
    const btn = document.createElement('button');
    btn.type = 'button';
    const isSel = selectedMandoServiceIds.includes(serv.id);
    btn.className = isSel ? 're-repair-btn active' : 're-repair-btn';
    btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
    btn.innerHTML = buildCompactRepairCardInner(serv, isSel, 'Mando');
    btn.onclick = () => selectMandoService(serv.id);
    grid.appendChild(btn);
  });
}

function selectMandoService(sId) {
  const idx = selectedMandoServiceIds.indexOf(sId);
  if (idx >= 0) {
    selectedMandoServiceIds.splice(idx, 1);
  } else {
    selectedMandoServiceIds.push(sId);
  }
  selectedMandoServiceId = selectedMandoServiceIds[0] || '';

  safeSetStyle('re-mando-service-selected-badge', 'display', 'none');
  safeSetStyle('controller-services-list', 'display', 'grid');
  safeSetStyle('wrapper-controller-services', 'display', 'block');

  populateMandoServices();

  if (selectedMandoServiceIds.length > 0) {
    safeSetStyle('wrapper-garantia-selection', 'display', 'block');
    renderWarrantyCards();
    calculateAndShowWidgetBudget();
  } else {
    hideBudgetBox();
  }
  updateSelectionTracker();
}

function changeMandoService() {
  selectedMandoServiceId = '';
  selectedMandoServiceIds = [];
  hideBudgetBox();
  safeSetStyle('re-mando-service-selected-badge', 'display', 'none');
  safeSetStyle('controller-services-list', 'display', 'grid');
  safeSetStyle('wrapper-controller-services', 'display', 'block');
  populateMandoServices();
  updateSelectionTracker();
}

// PC / Notebook
function populateComputadoras() {
  const grid = document.getElementById('pc-services-grid');
  if (!grid) return;
  grid.innerHTML = '';

  (PRECIOS_WIDGET.computadoras || []).forEach(serv => {
    const btn = document.createElement('button');
    btn.type = 'button';
    const isSel = selectedCompServiceIds.includes(serv.id);
    btn.className = isSel ? 're-repair-btn active' : 're-repair-btn';
    btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
    btn.innerHTML = buildCompactRepairCardInner(serv, isSel, 'Computadora');
    btn.onclick = () => selectCompService(serv.id);
    grid.appendChild(btn);
  });
}

function selectCompService(sId) {
  const idx = selectedCompServiceIds.indexOf(sId);
  if (idx >= 0) {
    selectedCompServiceIds.splice(idx, 1);
  } else {
    selectedCompServiceIds.push(sId);
  }
  selectedCompServiceId = selectedCompServiceIds[0] || '';

  safeSetStyle('re-comp-service-selected-badge', 'display', 'none');
  safeSetStyle('pc-services-grid', 'display', 'grid');
  safeSetStyle('wrapper-comp-services', 'display', 'block');

  populateComputadoras();

  if (selectedCompServiceIds.length > 0) {
    safeSetStyle('wrapper-garantia-selection', 'display', 'block');
    renderWarrantyCards();
    calculateAndShowWidgetBudget();
  } else {
    hideBudgetBox();
  }
  updateSelectionTracker();
}

function changeCompService() {
  selectedCompServiceId = '';
  selectedCompServiceIds = [];
  hideBudgetBox();
  safeSetStyle('re-comp-service-selected-badge', 'display', 'none');
  safeSetStyle('pc-services-grid', 'display', 'grid');
  safeSetStyle('wrapper-comp-services', 'display', 'block');
  populateComputadoras();
  updateSelectionTracker();
}

function refreshVisibleRepairPrices() {
  if (widgetCategory === 'Celular' && selectedModelObj) populatePhoneRepairs();
  else if (widgetCategory === 'Consola' && selectedConsoleId) populateConsoleServices();
  else if (widgetCategory === 'Mando' && selectedMandoId) populateMandoServices();
  else if (widgetCategory === 'Computadora') populateComputadoras();
}

// Calculate Budget
function calculateAndShowWidgetBudget() {
  const repairObjs = getSelectedRepairObjs();
  const box = document.getElementById('budget-summary-box');

  if (!repairObjs.length || !box) {
    if (box) box.style.display = 'none';
    return;
  }

  let sTitle = '';
  let sDesc = '';
  let sBadge = '';

  if (widgetCategory === 'Celular') {
    const customBrandVal = (document.getElementById('custom-brand')?.value || '').trim();
    const customModelVal = (document.getElementById('custom-model')?.value || '').trim();

    let cBrand = selectedBrand;
    let cModel = selectedModelObj ? selectedModelObj.name : '';

    if (selectedBrand === 'Otros' || (selectedModelObj && selectedModelObj.isCustom)) {
      cBrand = customBrandVal || selectedModelObj?.customBrand || 'Otra marca';
      cModel = customModelVal || selectedModelObj?.name || 'Modelo a consultar';
    }

    sBadge = `Celular | ${cBrand} ${cModel}`;
    if (repairObjs.length === 1) {
      sTitle = `${repairObjs[0].name} - ${cBrand} ${cModel}`;
      sDesc = repairObjs[0].note || 'Reparación profesional en nuestro laboratorio con repuestos de alta calidad y garantía oficial.';
    } else {
      sTitle = `${repairObjs.length} reparaciones para ${cBrand} ${cModel}`;
      sDesc = 'Detalle individual de cada reparación seleccionada y total combinado.';
    }
  } else if (widgetCategory === 'Consola') {
    const cObj = (PRECIOS_WIDGET.consolas || []).find(c => c.id === selectedConsoleId);
    const cName = cObj ? cObj.name : 'Consola';
    sBadge = `Consola | ${cName}`;
    if (repairObjs.length === 1) {
      sTitle = `${repairObjs[0].name} (${cName})`;
      sDesc = repairObjs[0].note || 'Servicio técnico especializado para consolas PlayStation con pasta térmica y pads de alta conductividad.';
    } else {
      sTitle = `${repairObjs.length} servicios para ${cName}`;
      sDesc = 'Detalle individual de cada servicio seleccionado y total combinado.';
    }
  } else if (widgetCategory === 'Mando') {
    const mObj = (PRECIOS_WIDGET.joysticks || []).find(j => j.id === selectedMandoId);
    const mName = mObj ? mObj.name : 'Mando';
    sBadge = `Mando | ${mName}`;
    if (repairObjs.length === 1) {
      sTitle = `${repairObjs[0].name} (${mName})`;
      sDesc = 'Reparación y calibración con componentes testeados de precisión para eliminar drift.';
    } else {
      sTitle = `${repairObjs.length} servicios para ${mName}`;
      sDesc = 'Detalle individual de cada servicio seleccionado y total combinado.';
    }
  } else if (widgetCategory === 'Computadora') {
    sBadge = 'PC / Notebook';
    if (repairObjs.length === 1) {
      sTitle = repairObjs[0].name;
      sDesc = repairObjs[0].note || 'Servicio técnico profesional y ampliación de componentes para notebooks y computadoras.';
    } else {
      sTitle = `${repairObjs.length} servicios para PC / Notebook`;
      sDesc = 'Detalle individual de cada servicio seleccionado y total combinado.';
    }
  }

  const wObj = getSelectedWarrantyObj();
  const resolvedDuration = getResolvedWarrantyDuration(repairObjs, wObj);
  const ultraGiftText = wObj.id === 'ultra' ? getResolvedUltraGiftText(repairObjs) : '';
  const combo = computeCombinedWarrantyDetails(repairObjs, wObj.id);
  const sPrice = combo.finalPrice;
  const isQuote = combo.isAllQuotes || !sPrice || sPrice === 'Consultar' || sPrice === 'A confirmar';

  safeSetText('summary-title', sTitle);
  safeSetText('summary-desc', sDesc);
  safeSetText('summary-badge', sBadge);

  // Desglose individual por cada reparación + fila de descuento multi-reparación
  const breakdownEl = document.getElementById('summary-repairs-breakdown');
  if (breakdownEl) {
    let listHtml = '';
    combo.items.forEach(item => {
      const iconMeta = getRepairIconAndCleanName(item.rep.name, widgetCategory);
      const d = item.details;
      const indOldHtml = d.hasDiscount
        ? `<span class="re-breakdown-old">${escapeWidgetHtml(d.originalPrice)}</span>`
        : '';
      const indPriceText = d.finalPrice || 'Consultar';
      listHtml += `
        <div class="re-summary-breakdown-item">
          <span class="re-breakdown-name">${iconMeta.emoji} ${escapeWidgetHtml(iconMeta.cleanName)}</span>
          <span class="re-breakdown-price-wrap">
            ${indOldHtml}
            <strong class="re-breakdown-price">${escapeWidgetHtml(indPriceText)}</strong>
          </span>
        </div>
      `;
    });

    if (combo.multiDiscountPct > 0 && combo.multiSavingText) {
      listHtml += `
        <div class="re-summary-discount-row">
          <span>🎁 Descuento por ${repairObjs.length} reparaciones (-${combo.multiDiscountPct}%)</span>
          <strong>${escapeWidgetHtml(combo.multiSavingText)}</strong>
        </div>
      `;
    }

    breakdownEl.innerHTML = listHtml;
    breakdownEl.style.display = 'flex';
  }

  if (combo.hasDiscount && !isQuote) {
    safeSetText('summary-price-old', combo.originalPrice);
    safeSetStyle('summary-price-old', 'display', 'inline-block');
    if (combo.discountPercent > 0) {
      safeSetText('summary-discount-pill', `-${combo.discountPercent}% OFF`);
      safeSetStyle('summary-discount-pill', 'display', 'inline-flex');
    } else {
      safeSetStyle('summary-discount-pill', 'display', 'none');
    }
  } else {
    safeSetText('summary-price-old', '');
    safeSetStyle('summary-price-old', 'display', 'none');
    safeSetText('summary-discount-pill', '');
    safeSetStyle('summary-discount-pill', 'display', 'none');
  }

  safeSetText('summary-price', sPrice);

  const badgeLabel = wObj.id === 'basic'
    ? (repairObjs.length === 1 && repairObjs[0]?.timeBasic && String(repairObjs[0].timeBasic).trim() ? `⚡ ${wObj.name}: ${resolvedDuration}` : `⚡ ${wObj.name}`)
    : `${wObj.icon} ${wObj.name}: ${resolvedDuration}`;
  safeSetText('summary-warranty-badge', badgeLabel);

  let subWarrantyText = `✓ ${resolvedDuration}`;
  if (wObj.id === 'basic') {
    subWarrantyText = `✓ ${resolvedDuration}`;
  } else if (wObj.id === 'ultra') {
    subWarrantyText = ultraGiftText
      ? `✓ ${resolvedDuration} · ${ultraGiftText}`
      : `✓ Cobertura ${resolvedDuration}`;
  } else {
    subWarrantyText = `✓ ${resolvedDuration} incluida`;
  }
  safeSetText('summary-warranty-sub', subWarrantyText);

  safeSetText('re-btn-text', isQuote ? 'Solicitar Presupuesto por WhatsApp' : 'Enviar Presupuesto por WhatsApp');
  box.style.display = 'flex';
  handleTermsConsentChange();
  refreshVisibleRepairPrices();
}

function sendWidgetWhatsApp() {
  if (!isTermsAccepted()) {
    triggerTermsAttention();
    return;
  }

  const repairObjs = getSelectedRepairObjs();
  const title = document.getElementById('summary-title')?.innerText || '';
  const badge = document.getElementById('summary-badge')?.innerText || '';
  const price = document.getElementById('summary-price')?.innerText || '';
  const wObj = getSelectedWarrantyObj();
  const combo = computeCombinedWarrantyDetails(repairObjs, wObj.id);
  const resolvedDuration = getResolvedWarrantyDuration(repairObjs, wObj);
  const ultraGiftText = wObj.id === 'ultra' ? getResolvedUltraGiftText(repairObjs) : '';
  const warrantyWaText = wObj.id === 'basic'
    ? (repairObjs.length === 1 && repairObjs[0]?.timeBasic && String(repairObjs[0].timeBasic).trim() ? `${wObj.name} (${resolvedDuration})` : wObj.name)
    : `${wObj.name} (${resolvedDuration})`;

  let text = `¡Hola NISSA! 👋 Armé este presupuesto desde el cotizador de la tienda:\n\n`;
  text += `⚙️ *Categoría:* ${widgetCategory}\n`;
  text += `📋 *Equipo:* ${badge}\n`;
  if (combo.items.length > 1) {
    text += `🔧 *Reparaciones elegidas:*\n`;
    combo.items.forEach(item => {
      const iconMeta = getRepairIconAndCleanName(item.rep.name, widgetCategory);
      text += `   • ${iconMeta.cleanName}: ${item.details.finalPrice || 'Consultar'}\n`;
    });
    if (combo.multiDiscountPct > 0 && combo.multiSavingText) {
      text += `🎁 *Descuento por ${combo.items.length} reparaciones (-${combo.multiDiscountPct}%):* ${combo.multiSavingText}\n`;
    }
  } else {
    text += `📦 *Servicio:* ${title}\n`;
  }
  text += `🛡️ *Garantía elegida:* ${warrantyWaText}\n`;
  if (ultraGiftText) {
    text += `📝 ${ultraGiftText}\n`;
  }
  text += `💰 *Total Estimado:* *${price}*\n\n`;
  text += `✓ He leído y acepto los términos y condiciones de servicio técnico.\n\n`;
  text += `¿Tienen disponibilidad de turnos para llevarlo? ¡Muchas gracias!`;

  const url = `https://wa.me/${PRECIOS_WIDGET.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank');
}

function resetWidget() {
  changeCategory();
}

// Click outside model search dropdown to close
document.addEventListener('click', (e) => {
  const dd = document.getElementById('widget-model-dropdown');
  const container = document.getElementById('re-model-selector-container');
  if (dd && container && !container.contains(e.target)) {
    showModelDropdown(false);
  }
});

function refreshCotizadorWithFreshData() {
  if (!widgetCategory) {
    return;
  }
  if (widgetCategory === 'Celular') {
    populateBrands();
    if (selectedBrand && selectedBrand !== 'Otros' && selectedModelObj && !selectedModelObj.isCustom) {
      const brandObj = (PRECIOS_WIDGET.celulares || []).find(c => c.brand === selectedBrand);
      if (brandObj && Array.isArray(brandObj.models)) {
        const refreshedModel = brandObj.models.find(m => m.name === selectedModelObj.name);
        if (refreshedModel) {
          selectedModelObj = refreshedModel;
        }
      }
      if (selectedModelObj) {
        populatePhoneRepairs();
      }
    }
  } else if (widgetCategory === 'Consola') {
    populateConsoles();
    if (selectedConsoleId) {
      populateConsoleServices();
    }
  } else if (widgetCategory === 'Mando') {
    populateMandos();
    if (selectedMandoId) {
      populateMandoServices();
    }
  } else if (widgetCategory === 'Computadora') {
    populateComputadoras();
  }

  const repairObjs = getSelectedRepairObjs();
  if (repairObjs.length > 0) {
    renderWarrantyCards();
    calculateAndShowWidgetBudget();
  }
}

// Auto-init on page load: estado inicial limpio
if (typeof window !== 'undefined') {
  window.selectWidgetCategory = selectWidgetCategory;
  window.changeCategory = changeCategory;
  window.resetWidget = resetWidget;
  window.changeBrand = changeBrand;
  window.selectBrand = selectBrand;
  window.selectModel = selectModel;
  window.changeModel = changeModel;
  window.filterModels = filterModels;
  window.editCustomPhone = editCustomPhone;
  window.customInputChanged = customInputChanged;
  window.advanceCustomPhone = advanceCustomPhone;
  window.selectPhoneRepair = selectPhoneRepair;
  window.changePhoneRepair = changePhoneRepair;
  window.selectConsole = selectConsole;
  window.changeConsole = changeConsole;
  window.selectConsoleService = selectConsoleService;
  window.changeConsoleService = changeConsoleService;
  window.selectMando = selectMando;
  window.changeMando = changeMando;
  window.selectMandoService = selectMandoService;
  window.changeMandoService = changeMandoService;
  window.selectCompService = selectCompService;
  window.changeCompService = changeCompService;
  window.selectWarranty = selectWarranty;
  window.focusWarrantySection = focusWarrantySection;
  window.handleTermsConsentChange = handleTermsConsentChange;
  window.triggerTermsAttention = triggerTermsAttention;
  window.toggleTermsCheckbox = toggleTermsCheckbox;
  window.activateModelSearchMode = activateModelSearchMode;
  window.deactivateModelSearchMode = deactivateModelSearchMode;
  window.toggleModelDropdown = toggleModelDropdown;
  window.sendWidgetWhatsApp = sendWidgetWhatsApp;
  window.computeWarrantyPrice = computeWarrantyPrice;
  window.renderWarrantyCards = renderWarrantyCards;
  window.getDynamicWarranties = getDynamicWarranties;
  window.refreshCotizadorWithFreshData = refreshCotizadorWithFreshData;
}

function initCotizadorWidget() {
  resetWidget();
  if (typeof window !== 'undefined' && window.__pendingWidgetCategory) {
    const pendingCat = window.__pendingWidgetCategory;
    window.__pendingWidgetCategory = null;
    selectWidgetCategory(pendingCat);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initCotizadorWidget);
} else {
  initCotizadorWidget();
}
