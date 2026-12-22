// Cotizador de Reparaciones NISSA
let widgetCategory = null;
let selectedBrand = '';
let selectedModelObj = null;
let selectedRepairId = '';
let selectedConsoleId = '';
let selectedConsoleServiceId = '';
let selectedMandoId = '';
let selectedMandoServiceId = '';
let selectedCompServiceId = '';
let selectedWarrantyId = 'estandar';
let extraRepairs = []; // [{ repairId: string, warrantyId: string, isChanging: boolean }]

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

function getWarrantyObjById(wId) {
  const list = getDynamicWarranties();
  return list.find(w => w.id === wId) || list[1];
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
  return getWarrantyObjById(selectedWarrantyId);
}

function getAllDeviceRepairsRaw() {
  if (widgetCategory === 'Celular') {
    return getFullRepairsForModel(selectedModelObj);
  }
  if (widgetCategory === 'Consola') {
    const cObj = (PRECIOS_WIDGET.consolas || []).find(c => c.id === selectedConsoleId);
    return cObj ? (cObj.repairs || []) : [];
  }
  if (widgetCategory === 'Mando') {
    const mObj = (PRECIOS_WIDGET.joysticks || []).find(j => j.id === selectedMandoId);
    return mObj ? (mObj.repairs || []) : [];
  }
  if (widgetCategory === 'Computadora') {
    return PRECIOS_WIDGET.computadoras || [];
  }
  return [];
}

function getAllAvailableDeviceRepairs() {
  return getAllDeviceRepairsRaw().filter(r => r && !r.isUnavailable && r.price !== 'NO REALIZAMOS');
}

function getPrimaryRepairId() {
  if (widgetCategory === 'Celular') return selectedRepairId;
  if (widgetCategory === 'Consola') return selectedConsoleServiceId;
  if (widgetCategory === 'Mando') return selectedMandoServiceId;
  if (widgetCategory === 'Computadora') return selectedCompServiceId;
  return '';
}

function getSelectedRepairObj() {
  const pId = getPrimaryRepairId();
  if (!pId) return null;
  return getAllDeviceRepairsRaw().find(r => r && r.id === pId) || null;
}

function getSelectedRepairEntries() {
  const entries = [];
  const primary = getSelectedRepairObj();
  if (primary) {
    entries.push({
      repairObj: primary,
      warrantyId: selectedWarrantyId,
      isPrimary: true,
      extraIndex: -1
    });
  }
  const allRepairs = getAllAvailableDeviceRepairs();
  extraRepairs.forEach((item, idx) => {
    if (!item || !item.repairId || item.isChanging) return;
    const found = allRepairs.find(r => r.id === item.repairId);
    if (found) {
      entries.push({
        repairObj: found,
        warrantyId: item.warrantyId || 'estandar',
        isPrimary: false,
        extraIndex: idx
      });
    }
  });
  return entries;
}

function getSelectedRepairObjs() {
  return getSelectedRepairEntries().map(e => e.repairObj);
}

function getUsedRepairIds(excludeExtraIndex = -1) {
  const used = new Set();
  const pId = getPrimaryRepairId();
  if (pId) used.add(pId);
  extraRepairs.forEach((item, idx) => {
    if (idx !== excludeExtraIndex && item && item.repairId) {
      used.add(item.repairId);
    }
  });
  return used;
}

function getAvailableExtraRepairs(excludeExtraIndex = -1) {
  const used = getUsedRepairIds(excludeExtraIndex);
  return getAllAvailableDeviceRepairs().filter(r => !used.has(r.id));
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

function computeWarrantyPriceDetails(rawPriceOrRepair, warrantyId, ignoreItemDiscounts = false) {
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
    if (warrantyId === 'basic' && rep.priceBasic !== undefined && rep.priceBasic !== null && String(rep.priceBasic).trim() !== '') {
      rawPrice = rep.priceBasic;
      hasManualOverride = true;
    } else if (warrantyId === 'ultra' && rep.priceUltra !== undefined && rep.priceUltra !== null && String(rep.priceUltra).trim() !== '') {
      rawPrice = rep.priceUltra;
      hasManualOverride = true;
    } else {
      rawPrice = rep.price;
    }

    if (!ignoreItemDiscounts) {
      const tierField = warrantyId === 'basic' ? 'discountBasic' : (warrantyId === 'ultra' ? 'discountUltra' : 'discountEstandar');
      const tierRaw = rep[tierField];
      const hasTierField = tierRaw !== undefined && tierRaw !== null && String(tierRaw).trim() !== '';
      const rawPct = hasTierField ? Number(tierRaw) : Number(rep.discountPercent);
      if (Number.isFinite(rawPct) && rawPct > 0) {
        itemDiscountPct = Math.min(95, Math.max(0, rawPct));
      }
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

  // Los descuentos nunca se acumulan: se aplica únicamente un descuento por vez (individual de la reparación o ajuste negativo de garantía)
  const markupPct = (!hasManualOverride && effectivePct > 0) ? effectivePct : 0;
  let baseOriginalStr = applyPercentToRawPrice(rawPrice, markupPct);
  let finalPrice = baseOriginalStr;
  let appliedDiscountPct = 0;

  if (!ignoreItemDiscounts) {
    if (itemDiscountPct > 0) {
      appliedDiscountPct = Math.min(95, itemDiscountPct);
      finalPrice = applyPercentToRawPrice(baseOriginalStr, -appliedDiscountPct);
    } else if (!hasManualOverride && effectivePct < 0 && warrantyId !== 'basic') {
      appliedDiscountPct = Math.min(95, Math.abs(effectivePct));
      finalPrice = applyPercentToRawPrice(baseOriginalStr, -appliedDiscountPct);
    } else if (!hasManualOverride && effectivePct < 0) {
      finalPrice = applyPercentToRawPrice(rawPrice, effectivePct);
    }
  } else if (!hasManualOverride && effectivePct < 0 && warrantyId === 'basic') {
    finalPrice = applyPercentToRawPrice(rawPrice, 0);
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

function computeCombinedEntriesDetails(entries) {
  const list = Array.isArray(entries) ? entries : [];
  const multiDiscountPct = getMultiRepairDiscountPercent(list.length);
  const useMultiOnly = list.length >= 2 && multiDiscountPct > 0;

  const items = list.map(entry => {
    // Si hay 2 o más reparaciones y hay descuento multi-reparación, calculamos el precio base con la garantía estándar y anulamos TODOS los descuentos individuales
    const effectiveWarrantyForBase = useMultiOnly ? 'estandar' : entry.warrantyId;
    return {
      ...entry,
      rep: entry.repairObj,
      details: computeWarrantyPriceDetails(entry.repairObj, effectiveWarrantyForBase, useMultiOnly)
    };
  });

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

  const multiFactor = useMultiOnly ? Math.max(0, 1 - multiDiscountPct / 100) : 1;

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

  const hadTierDiscount = !useMultiOnly && items.some(it => it.details.hasDiscount);
  const hasDiscount = !isAllQuotes && ((useMultiOnly && multiDiscountPct > 0) || hadTierDiscount) && (origArs > finalArs || origUsd > finalUsd);

  let effectiveDiscountPct = 0;
  if (hasDiscount) {
    if (useMultiOnly && multiDiscountPct > 0) {
      effectiveDiscountPct = multiDiscountPct;
    } else {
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
  }

  let multiSavingText = '';
  if (useMultiOnly && multiDiscountPct > 0 && (multiSavingArs > 0 || multiSavingUsd > 0)) {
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
    multiDiscountPct: useMultiOnly ? multiDiscountPct : 0,
    multiSavingText
  };
}

function computeWarrantyPrice(rawPriceOrRepair, warrantyId) {
  return computeWarrantyPriceDetails(rawPriceOrRepair, warrantyId).finalPrice;
}

function buildWarrantyCardsInto(container, repairObj, activeWarrantyId, onSelectWarranty) {
  if (!container || !repairObj) return;
  const ultraGiftText = getResolvedUltraGiftText([repairObj]);

  container.innerHTML = '';
  getDynamicWarranties().forEach(w => {
    const isAct = w.id === activeWarrantyId;
    const details = computeWarrantyPriceDetails(repairObj, w.id);
    const finalPriceStr = details.finalPrice;
    const resolvedDuration = getResolvedWarrantyDuration([repairObj], w);

    const card = document.createElement('button');
    card.type = 'button';
    card.className = `re-garantia-btn ${isAct ? 'active' : ''}`;
    card.setAttribute('aria-pressed', isAct ? 'true' : 'false');
    card.onclick = () => onSelectWarranty(w.id);

    let priceTagHtml = '';
    if (!details.isQuote && finalPriceStr && finalPriceStr !== 'Consultar' && finalPriceStr !== 'NO REALIZAMOS') {
      const oldRowHtml = details.hasDiscount
        ? `<div class="re-garantia-price-top">
            <span class="re-garantia-price-old">${escapeWidgetHtml(details.originalPrice)}</span>
            ${details.discountPercent > 0 ? `<span class="re-garantia-discount-badge">-${details.discountPercent}%</span>` : ''}
          </div>`
        : '';
      priceTagHtml = `<div class="re-garantia-price-line${details.hasDiscount ? ' has-discount' : ''}">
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

function renderWarrantyCards() {
  const container = document.getElementById('widget-garantias-grid');
  if (!container) return;
  const repairObj = getSelectedRepairObj();
  if (!repairObj) return;
  buildWarrantyCardsInto(container, repairObj, selectedWarrantyId, selectWarranty);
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

  const entries = getSelectedRepairEntries();
  entries.forEach((entry, idx) => {
    const iconMeta = getRepairIconAndCleanName(entry.repairObj.name, widgetCategory);
    const wObj = getWarrantyObjById(entry.warrantyId);
    const action = entry.isPrimary
      ? (widgetCategory === 'Celular'
          ? 'changePhoneRepair()'
          : widgetCategory === 'Consola'
            ? 'changeConsoleService()'
            : widgetCategory === 'Mando'
              ? 'changeMandoService()'
              : 'changeCompService()')
      : `removeExtraRepair(${entry.extraIndex})`;
    const titleTip = entry.isPrimary ? 'Cambiar reparación' : 'Quitar reparación';
    pillsHtml += arrow;
    pillsHtml += `<button type="button" onclick="${action}" title="${titleTip}" style="display:inline-flex;align-items:center;gap:5px;background:#f0fdf4;color:#15803d;border:1px solid #bbf7d0;padding:4px 9px;border-radius:20px;font-size:11px;font-weight:700;cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,0.05);transition:all 0.15s;">
      <span>${entries.length > 1 ? `#${idx + 1} ` : ''}${iconMeta.emoji} ${escapeWidgetHtml(iconMeta.cleanName)} · ${escapeWidgetHtml(wObj.name)}</span>
      <span style="font-size:10px;color:#22c55e;font-weight:900;">${entry.isPrimary ? '✎' : '✕'}</span>
    </button>`;
  });

  container.innerHTML = pillsHtml;
  bar.style.display = 'flex';
}

function clearSelections() {
  selectedBrand = '';
  selectedModelObj = null;
  selectedRepairId = '';
  selectedConsoleId = '';
  selectedConsoleServiceId = '';
  selectedMandoId = '';
  selectedMandoServiceId = '';
  selectedCompServiceId = '';
  selectedWarrantyId = 'estandar';
  extraRepairs = [];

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
  safeSetStyle('extra-repairs-container', 'display', 'none');
  safeSetStyle('wrapper-add-extra-repair', 'display', 'none');
  const extraContainer = document.getElementById('extra-repairs-container');
  if (extraContainer) extraContainer.innerHTML = '';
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
  extraRepairs = [];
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
  extraRepairs = [];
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
  extraRepairs = [];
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
  extraRepairs = [];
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
  selectedRepairId = '';
  extraRepairs = [];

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
  extraRepairs = [];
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
  return `
    ${isSelected ? '<span class="re-card-check" aria-hidden="true">✓</span>' : ''}
    <div class="re-repair-icon-bg" aria-hidden="true">${iconMeta.emoji}</div>
    <div class="re-repair-card-meta">
      <span class="re-repair-btn-text">${escapeWidgetHtml(iconMeta.cleanName)}</span>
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
      const isSel = selectedRepairId === rep.id;
      btn.className = isSel ? 're-repair-btn active' : 're-repair-btn';
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      btn.innerHTML = buildCompactRepairCardInner(rep, isSel, 'Celular');
      btn.onclick = () => selectPhoneRepair(rep.id);
    }
    grid.appendChild(btn);
  });
}

function selectPhoneRepair(repairId) {
  selectedRepairId = repairId;
  // Si esta reparación estaba agregada más adelante como adicional, la evitamos duplicar
  extraRepairs = extraRepairs.filter(ex => ex.repairId !== repairId);

  const repObj = getSelectedRepairObj();
  if (!repObj) return;
  const iconMeta = getRepairIconAndCleanName(repObj.name, 'Celular');

  safeSetText('re-selected-phone-repair-name', `${iconMeta.emoji} ${iconMeta.cleanName}`);
  safeSetText('re-selected-phone-repair-note', repObj.note || 'Reparación seleccionada');
  safeSetStyle('re-phone-repair-selected-badge', 'display', 'flex');
  safeSetStyle('widget-phone-repairs-grid', 'display', 'none');
  safeSetStyle('wrapper-phone-repairs-section', 'display', 'block');

  onPrimaryRepairCompleted();
}

function changePhoneRepair() {
  selectedRepairId = '';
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
  extraRepairs = [];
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
  extraRepairs = [];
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
    const isSel = selectedConsoleServiceId === serv.id;
    btn.className = isSel ? 're-repair-btn active' : 're-repair-btn';
    btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
    btn.innerHTML = buildCompactRepairCardInner(serv, isSel, 'Consola');
    btn.onclick = () => selectConsoleService(serv.id);
    grid.appendChild(btn);
  });
}

function selectConsoleService(sId) {
  selectedConsoleServiceId = sId;
  extraRepairs = extraRepairs.filter(ex => ex.repairId !== sId);

  const servObj = getSelectedRepairObj();
  if (!servObj) return;
  const iconMeta = getRepairIconAndCleanName(servObj.name, 'Consola');

  safeSetText('re-selected-console-service-name', `${iconMeta.emoji} ${iconMeta.cleanName}`);
  safeSetText('re-selected-console-service-note', servObj.note || 'Servicio seleccionado');
  safeSetStyle('re-console-service-selected-badge', 'display', 'flex');
  safeSetStyle('console-services-list', 'display', 'none');
  safeSetStyle('wrapper-console-services', 'display', 'block');

  onPrimaryRepairCompleted();
}

function changeConsoleService() {
  selectedConsoleServiceId = '';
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
  extraRepairs = [];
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
  extraRepairs = [];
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
    const isSel = selectedMandoServiceId === serv.id;
    btn.className = isSel ? 're-repair-btn active' : 're-repair-btn';
    btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
    btn.innerHTML = buildCompactRepairCardInner(serv, isSel, 'Mando');
    btn.onclick = () => selectMandoService(serv.id);
    grid.appendChild(btn);
  });
}

function selectMandoService(sId) {
  selectedMandoServiceId = sId;
  extraRepairs = extraRepairs.filter(ex => ex.repairId !== sId);

  const servObj = getSelectedRepairObj();
  if (!servObj) return;
  const iconMeta = getRepairIconAndCleanName(servObj.name, 'Mando');

  safeSetText('re-selected-mando-service-name', `${iconMeta.emoji} ${iconMeta.cleanName}`);
  safeSetText('re-selected-mando-service-note', servObj.note || 'Servicio de mando seleccionado');
  safeSetStyle('re-mando-service-selected-badge', 'display', 'flex');
  safeSetStyle('controller-services-list', 'display', 'none');
  safeSetStyle('wrapper-controller-services', 'display', 'block');

  onPrimaryRepairCompleted();
}

function changeMandoService() {
  selectedMandoServiceId = '';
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
    const isSel = selectedCompServiceId === serv.id;
    btn.className = isSel ? 're-repair-btn active' : 're-repair-btn';
    btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
    btn.innerHTML = buildCompactRepairCardInner(serv, isSel, 'Computadora');
    btn.onclick = () => selectCompService(serv.id);
    grid.appendChild(btn);
  });
}

function selectCompService(sId) {
  selectedCompServiceId = sId;
  extraRepairs = extraRepairs.filter(ex => ex.repairId !== sId);

  const servObj = getSelectedRepairObj();
  if (!servObj) return;
  const iconMeta = getRepairIconAndCleanName(servObj.name, 'Computadora');

  safeSetText('re-selected-comp-service-name', `${iconMeta.emoji} ${iconMeta.cleanName}`);
  safeSetText('re-selected-comp-service-note', servObj.note || 'Servicio seleccionado');
  safeSetStyle('re-comp-service-selected-badge', 'display', 'flex');
  safeSetStyle('pc-services-grid', 'display', 'none');
  safeSetStyle('wrapper-comp-services', 'display', 'block');

  onPrimaryRepairCompleted();
}

function changeCompService() {
  selectedCompServiceId = '';
  hideBudgetBox();
  safeSetStyle('re-comp-service-selected-badge', 'display', 'none');
  safeSetStyle('pc-services-grid', 'display', 'grid');
  safeSetStyle('wrapper-comp-services', 'display', 'block');
  populateComputadoras();
  updateSelectionTracker();
}

function onPrimaryRepairCompleted() {
  safeSetStyle('wrapper-garantia-selection', 'display', 'block');
  renderWarrantyCards();
  renderExtraRepairsSection();
  updateAddExtraRepairButton();
  calculateAndShowWidgetBudget();
  updateSelectionTracker();
}

// ============================================================
// REPARACIONES ADICIONALES SECUENCIALES ("Agregar otra reparación")
// ============================================================
function startAddExtraRepair() {
  if (!getSelectedRepairObj()) return;
  const hasOpenPicker = extraRepairs.some(item => !item.repairId || item.isChanging);
  if (hasOpenPicker) return;

  const available = getAvailableExtraRepairs(-1);
  if (available.length === 0) return;

  extraRepairs.push({
    repairId: '',
    warrantyId: 'estandar',
    isChanging: true
  });

  renderExtraRepairsSection();
  updateAddExtraRepairButton();
  updateSelectionTracker();

  const newIdx = extraRepairs.length - 1;
  const cardEl = document.getElementById(`re-extra-step-${newIdx}`);
  if (cardEl && typeof cardEl.scrollIntoView === 'function') {
    cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function selectExtraRepair(extraIdx, repairId) {
  const item = extraRepairs[extraIdx];
  if (!item) return;
  item.repairId = repairId;
  item.isChanging = false;
  if (!item.warrantyId) item.warrantyId = 'estandar';

  renderExtraRepairsSection();
  updateAddExtraRepairButton();
  calculateAndShowWidgetBudget();
  updateSelectionTracker();
}

function changeExtraRepair(extraIdx) {
  const item = extraRepairs[extraIdx];
  if (!item) return;
  item.isChanging = true;
  item.repairId = '';

  renderExtraRepairsSection();
  updateAddExtraRepairButton();
  calculateAndShowWidgetBudget();
  updateSelectionTracker();
}

function selectExtraWarranty(extraIdx, warrantyId) {
  const item = extraRepairs[extraIdx];
  if (!item) return;
  item.warrantyId = warrantyId;

  renderExtraRepairsSection();
  calculateAndShowWidgetBudget();
  updateSelectionTracker();
}

function removeExtraRepair(extraIdx) {
  if (extraIdx < 0 || extraIdx >= extraRepairs.length) return;
  extraRepairs.splice(extraIdx, 1);

  renderExtraRepairsSection();
  updateAddExtraRepairButton();
  calculateAndShowWidgetBudget();
  updateSelectionTracker();
}

function renderExtraRepairsSection() {
  const container = document.getElementById('extra-repairs-container');
  if (!container) return;

  if (!getSelectedRepairObj() || extraRepairs.length === 0) {
    container.innerHTML = '';
    container.style.display = 'none';
    return;
  }

  container.innerHTML = '';
  container.style.display = 'flex';

  const allRepairs = getAllAvailableDeviceRepairs();

  extraRepairs.forEach((item, idx) => {
    const stepNumber = idx + 2;
    const card = document.createElement('div');
    card.className = 're-extra-step-card';
    card.id = `re-extra-step-${idx}`;

    const header = document.createElement('div');
    header.className = 're-extra-step-header';
    header.innerHTML = `
      <span class="re-extra-step-title">
        <span class="re-extra-step-num">Reparación ${stepNumber}</span>
        <span>${item.repairId && !item.isChanging ? 'Reparación adicional' : 'Elegí otra reparación disponible'}</span>
      </span>
    `;
    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 're-extra-remove-btn';
    removeBtn.innerText = item.repairId && !item.isChanging ? '✕ Quitar' : '✕ Cancelar';
    removeBtn.onclick = () => removeExtraRepair(idx);
    header.appendChild(removeBtn);
    card.appendChild(header);

    const selectedRep = item.repairId ? allRepairs.find(r => r.id === item.repairId) : null;

    if (!selectedRep || item.isChanging) {
      const available = getAvailableExtraRepairs(idx);
      const grid = document.createElement('div');
      grid.className = widgetCategory === 'Celular' ? 're-grid-repairs' : 're-grid-services';
      grid.id = `re-extra-repairs-grid-${idx}`;

      if (available.length === 0) {
        const empty = document.createElement('div');
        empty.className = 're-dropdown-empty';
        empty.innerText = 'Ya seleccionaste todas las reparaciones disponibles para este equipo.';
        card.appendChild(empty);
      } else {
        available.forEach(rep => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 're-repair-btn';
          btn.innerHTML = buildCompactRepairCardInner(rep, false, widgetCategory);
          btn.onclick = () => selectExtraRepair(idx, rep.id);
          grid.appendChild(btn);
        });
        card.appendChild(grid);
      }
    } else {
      const iconMeta = getRepairIconAndCleanName(selectedRep.name, widgetCategory);
      const badge = document.createElement('div');
      badge.className = 're-selected-summary-badge';
      badge.innerHTML = `
        <div class="re-selected-summary-left">
          <div class="re-selected-check-icon">✓</div>
          <div class="re-selected-info-text">
            <span class="re-selected-tag">Reparación ${stepNumber} seleccionada</span>
            <h4 class="re-selected-name">${iconMeta.emoji} ${escapeWidgetHtml(iconMeta.cleanName)}</h4>
            <span class="re-selected-sub">${escapeWidgetHtml(selectedRep.note || 'Reparación adicional')}</span>
          </div>
        </div>
      `;
      const changeBtn = document.createElement('button');
      changeBtn.type = 'button';
      changeBtn.className = 're-change-btn';
      changeBtn.innerText = 'Cambiar';
      changeBtn.onclick = () => changeExtraRepair(idx);
      badge.appendChild(changeBtn);
      card.appendChild(badge);

      // Selector de garantía separado para esta reparación adicional
      const warWrap = document.createElement('div');
      warWrap.className = 're-sub-section';
      warWrap.innerHTML = `
        <div class="re-section-label" style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
          <span>🛡️ Tiempo de Garantía para esta reparación:</span>
        </div>
      `;
      const warGrid = document.createElement('div');
      warGrid.className = 're-garantias-grid';
      warGrid.id = `re-extra-garantias-grid-${idx}`;
      buildWarrantyCardsInto(warGrid, selectedRep, item.warrantyId || 'estandar', (wId) => {
        selectExtraWarranty(idx, wId);
      });
      warWrap.appendChild(warGrid);
      card.appendChild(warWrap);
    }

    container.appendChild(card);
  });
}

function updateAddExtraRepairButton() {
  const wrap = document.getElementById('wrapper-add-extra-repair');
  const promoEl = document.getElementById('re-add-extra-promo');
  const stepTag = document.getElementById('primary-warranty-step-tag');
  if (!wrap) return;

  const primary = getSelectedRepairObj();
  if (!primary) {
    wrap.style.display = 'none';
    if (stepTag) stepTag.style.display = 'inline-block';
    return;
  }

  const hasOpenPicker = extraRepairs.some(item => !item.repairId || item.isChanging);
  const available = getAvailableExtraRepairs(-1);

  if (stepTag) {
    stepTag.style.display = extraRepairs.length === 0 ? 'inline-block' : 'none';
  }

  if (hasOpenPicker || available.length === 0) {
    wrap.style.display = 'none';
    return;
  }

  const nextCount = getSelectedRepairEntries().length + 1;
  const nextMultiPct = getMultiRepairDiscountPercent(nextCount);
  if (promoEl) {
    if (nextMultiPct > 0) {
      promoEl.innerText = `-${nextMultiPct}% OFF acumulable`;
      promoEl.style.display = 'inline-block';
    } else {
      promoEl.innerText = '';
      promoEl.style.display = 'none';
    }
  }

  wrap.style.display = 'flex';
}

function refreshVisibleRepairPrices() {
  if (getSelectedRepairObj()) {
    renderWarrantyCards();
    renderExtraRepairsSection();
    updateAddExtraRepairButton();
  }
}

// Calculate Budget
function calculateAndShowWidgetBudget() {
  const entries = getSelectedRepairEntries();
  const box = document.getElementById('budget-summary-box');

  if (!entries.length || !box) {
    if (box) box.style.display = 'none';
    return;
  }

  const repairObjs = entries.map(e => e.repairObj);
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
      sDesc = 'Detalle individual de cada reparación, su garantía elegida y total combinado.';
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
      sDesc = 'Detalle individual de cada servicio, su garantía elegida y total combinado.';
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
      sDesc = 'Detalle individual de cada servicio, su garantía elegida y total combinado.';
    }
  } else if (widgetCategory === 'Computadora') {
    sBadge = 'PC / Notebook';
    if (repairObjs.length === 1) {
      sTitle = repairObjs[0].name;
      sDesc = repairObjs[0].note || 'Servicio técnico profesional y ampliación de componentes para notebooks y computadoras.';
    } else {
      sTitle = `${repairObjs.length} servicios para PC / Notebook`;
      sDesc = 'Detalle individual de cada servicio, su garantía elegida y total combinado.';
    }
  }

  const combo = computeCombinedEntriesDetails(entries);
  const sPrice = combo.finalPrice;
  const isQuote = combo.isAllQuotes || !sPrice || sPrice === 'Consultar' || sPrice === 'A confirmar';

  safeSetText('summary-title', sTitle);
  safeSetText('summary-desc', sDesc);
  safeSetText('summary-badge', sBadge);

  // Desglose individual por cada reparación + garantía elegida + fila de descuento multi-reparación
  const breakdownEl = document.getElementById('summary-repairs-breakdown');
  if (breakdownEl) {
    let listHtml = '';
    combo.items.forEach(item => {
      const iconMeta = getRepairIconAndCleanName(item.rep.name, widgetCategory);
      const wObj = getWarrantyObjById(item.warrantyId);
      const wDur = getResolvedWarrantyDuration([item.rep], wObj);
      const d = item.details;
      const indOldHtml = d.hasDiscount
        ? `<span class="re-breakdown-old">${escapeWidgetHtml(d.originalPrice)}</span>`
        : '';
      const indPriceText = d.finalPrice || 'Consultar';
      listHtml += `
        <div class="re-summary-breakdown-item">
          <div class="re-breakdown-meta">
            <span class="re-breakdown-name">${iconMeta.emoji} ${escapeWidgetHtml(iconMeta.cleanName)}</span>
            <span class="re-breakdown-sub">${wObj.icon} ${escapeWidgetHtml(wObj.name)} (${escapeWidgetHtml(wDur)})</span>
          </div>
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
          <span>🎁 Descuento por ${entries.length} reparaciones (-${combo.multiDiscountPct}%)</span>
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

  const primaryWObj = getSelectedWarrantyObj();
  const primaryDuration = getResolvedWarrantyDuration([entries[0].repairObj], primaryWObj);
  const ultraGiftText = entries.some(e => e.warrantyId === 'ultra')
    ? getResolvedUltraGiftText(entries.filter(e => e.warrantyId === 'ultra').map(e => e.repairObj))
    : '';

  if (entries.length === 1) {
    const badgeLabel = primaryWObj.id === 'basic'
      ? (entries[0].repairObj?.timeBasic && String(entries[0].repairObj.timeBasic).trim() ? `⚡ ${primaryWObj.name}: ${primaryDuration}` : `⚡ ${primaryWObj.name}`)
      : `${primaryWObj.icon} ${primaryWObj.name}: ${primaryDuration}`;
    safeSetText('summary-warranty-badge', badgeLabel);

    let subWarrantyText = `✓ ${primaryDuration}`;
    if (primaryWObj.id === 'ultra') {
      subWarrantyText = ultraGiftText
        ? `✓ ${primaryDuration} · ${ultraGiftText}`
        : `✓ Cobertura ${primaryDuration}`;
    } else if (primaryWObj.id !== 'basic') {
      subWarrantyText = `✓ ${primaryDuration} incluida`;
    }
    safeSetText('summary-warranty-sub', subWarrantyText);
  } else {
    const uniqueNames = [...new Set(entries.map(e => getWarrantyObjById(e.warrantyId).name))];
    safeSetText('summary-warranty-badge', `🛡️ Garantías: ${uniqueNames.join(' / ')}`);
    safeSetText('summary-warranty-sub', ultraGiftText ? `✓ ${ultraGiftText}` : '✓ Garantía seleccionada por cada reparación');
  }

  safeSetText('re-btn-text', isQuote ? 'Solicitar Presupuesto por WhatsApp' : 'Enviar Presupuesto por WhatsApp');
  box.style.display = 'flex';
  handleTermsConsentChange();
}

function sendWidgetWhatsApp() {
  if (!isTermsAccepted()) {
    triggerTermsAttention();
    return;
  }

  const entries = getSelectedRepairEntries();
  if (!entries.length) return;

  const title = document.getElementById('summary-title')?.innerText || '';
  const badge = document.getElementById('summary-badge')?.innerText || '';
  const price = document.getElementById('summary-price')?.innerText || '';
  const combo = computeCombinedEntriesDetails(entries);

  const ultraGiftText = entries.some(e => e.warrantyId === 'ultra')
    ? getResolvedUltraGiftText(entries.filter(e => e.warrantyId === 'ultra').map(e => e.repairObj))
    : '';

  let text = `¡Hola NISSA! 👋 Armé este presupuesto desde el cotizador de la tienda:\n\n`;
  text += `⚙️ *Categoría:* ${widgetCategory}\n`;
  text += `📋 *Equipo:* ${badge}\n`;

  if (combo.items.length > 1) {
    text += `🔧 *Reparaciones elegidas:*\n`;
    combo.items.forEach((item, idx) => {
      const iconMeta = getRepairIconAndCleanName(item.rep.name, widgetCategory);
      const wObj = getWarrantyObjById(item.warrantyId);
      const wDur = getResolvedWarrantyDuration([item.rep], wObj);
      const wTxt = wObj.id === 'basic'
        ? (item.rep?.timeBasic && String(item.rep.timeBasic).trim() ? `${wObj.name} (${wDur})` : wObj.name)
        : `${wObj.name} (${wDur})`;
      text += `   ${idx + 1}. ${iconMeta.cleanName}: ${item.details.finalPrice || 'Consultar'} — Garantía: ${wTxt}\n`;
    });
    if (combo.multiDiscountPct > 0 && combo.multiSavingText) {
      text += `🎁 *Descuento por ${combo.items.length} reparaciones (-${combo.multiDiscountPct}%):* ${combo.multiSavingText}\n`;
    }
  } else {
    const wObj = getWarrantyObjById(entries[0].warrantyId);
    const wDur = getResolvedWarrantyDuration([entries[0].repairObj], wObj);
    const warrantyWaText = wObj.id === 'basic'
      ? (entries[0].repairObj?.timeBasic && String(entries[0].repairObj.timeBasic).trim() ? `${wObj.name} (${wDur})` : wObj.name)
      : `${wObj.name} (${wDur})`;
    text += `📦 *Servicio:* ${title}\n`;
    text += `🛡️ *Garantía elegida:* ${warrantyWaText}\n`;
  }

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

  if (getSelectedRepairObj()) {
    renderWarrantyCards();
    renderExtraRepairsSection();
    updateAddExtraRepairButton();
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
  window.startAddExtraRepair = startAddExtraRepair;
  window.selectExtraRepair = selectExtraRepair;
  window.changeExtraRepair = changeExtraRepair;
  window.selectExtraWarranty = selectExtraWarranty;
  window.removeExtraRepair = removeExtraRepair;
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
