(() => {
  "use strict";

  const DRAFT_KEY = "saudi-invoice:draft:v1";
  const VAT_RATES = { S: 0.15, Z: 0, E: 0 };
  const VAT_LABELS = { S: "15%", Z: "0%", E: "Exempt" };

  const DOC_CONFIG = {
    standard: {
      kind: "invoice",
      code: "388",
      prefix: "INV",
      titleAr: "فاتورة ضريبية",
      titleEn: "TAX INVOICE",
      metaEn: "Invoice No.",
      metaAr: "رقم الفاتورة",
      detailsEn: "Invoice details",
      detailsAr: "بيانات الفاتورة",
      numberLabel: "Invoice number / رقم الفاتورة",
      dueLabel: "Due date",
    },
    simplified: {
      kind: "invoice",
      code: "388",
      prefix: "INV",
      titleAr: "فاتورة ضريبية مبسطة",
      titleEn: "SIMPLIFIED TAX INVOICE",
      metaEn: "Invoice No.",
      metaAr: "رقم الفاتورة",
      detailsEn: "Invoice details",
      detailsAr: "بيانات الفاتورة",
      numberLabel: "Invoice number / رقم الفاتورة",
      dueLabel: "Due date",
    },
    credit: {
      kind: "credit",
      code: "381",
      prefix: "CN",
      titleAr: "إشعار دائن ضريبي",
      titleEn: "TAX CREDIT NOTE",
      titleArSimp: "إشعار دائن ضريبي مبسط",
      titleEnSimp: "SIMPLIFIED TAX CREDIT NOTE",
      metaEn: "Credit Note No.",
      metaAr: "رقم الإشعار الدائن",
      detailsEn: "Credit note details",
      detailsAr: "بيانات الإشعار الدائن",
      numberLabel: "Credit note number / رقم الإشعار الدائن",
      dueLabel: "Due date",
    },
    debit: {
      kind: "debit",
      code: "383",
      prefix: "DBN",
      titleAr: "إشعار مدين ضريبي",
      titleEn: "TAX DEBIT NOTE",
      titleArSimp: "إشعار مدين ضريبي مبسط",
      titleEnSimp: "SIMPLIFIED TAX DEBIT NOTE",
      metaEn: "Debit Note No.",
      metaAr: "رقم الإشعار المدين",
      detailsEn: "Debit note details",
      detailsAr: "بيانات الإشعار المدين",
      numberLabel: "Debit note number / رقم الإشعار المدين",
      dueLabel: "Due date",
    },
    quotation: {
      kind: "quotation",
      prefix: "QT",
      titleAr: "عرض سعر",
      titleEn: "QUOTATION",
      detailsEn: "Quotation details",
      detailsAr: "بيانات العرض",
      numberLabel: "Quotation number / رقم العرض",
      dueLabel: "Valid until / صالح حتى",
    },
    proforma: {
      kind: "proforma",
      prefix: "PF",
      titleAr: "فاتورة أولية",
      titleEn: "PROFORMA INVOICE",
      detailsEn: "Proforma details",
      detailsAr: "بيانات الفاتورة الأولية",
      numberLabel: "Proforma number / رقم الفاتورة الأولية",
      dueLabel: "Valid until / صالح حتى",
    },
    delivery: {
      kind: "delivery",
      prefix: "DN",
      titleAr: "سند تسليم",
      titleEn: "DELIVERY NOTE",
      detailsEn: "Delivery details",
      detailsAr: "بيانات التسليم",
      numberLabel: "Delivery note number / رقم سند التسليم",
      dueLabel: "Due date",
    },
  };

  // Longest prefixes first so DBN-… is not mistaken for DN-…
  const DOC_PREFIXES = ["INV", "DBN", "QT", "DN", "CN", "PF"];
  const FORMATS = { emerald: "Emerald", navy: "Navy", burgundy: "Burgundy", graphite: "Graphite" };

  // Resolve the active config, applying the simplified (B2C) variant for credit / debit notes.
  function activeConfig() {
    const cfg = DOC_CONFIG[state.docType] || DOC_CONFIG.standard;
    const kind = cfg.kind;
    const simplified = kind === "invoice"
      ? state.docType === "simplified"
      : (kind === "credit" || kind === "debit") && state.noteMode === "simplified";
    return {
      ...cfg,
      simplified,
      titleAr: simplified && cfg.titleArSimp ? cfg.titleArSimp : cfg.titleAr,
      titleEn: simplified && cfg.titleEnSimp ? cfg.titleEnSimp : cfg.titleEn,
    };
  }

  // ---------- Helpers ----------

  const $ = (id) => document.getElementById(id);

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[c]));
  }

  function xesc(value) {
    return esc(String(value ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ""));
  }

  function nl2br(value) {
    return esc(value).replace(/\r?\n/g, "<br>");
  }

  function num(value) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function round2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  function money(n) {
    return round2(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  // Plain decimal for XML (no thousands separators)
  function amt(n) {
    return round2(n).toFixed(2);
  }

  function plainQty(q) {
    return String(Math.round(num(q) * 10000) / 10000);
  }

  function isoDate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function addDaysISO(iso, days) {
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(y, m - 1, d, 12);
    dt.setDate(dt.getDate() + days);
    return isoDate(dt);
  }

  function fmtDate(iso) {
    if (!iso) return "—";
    const parts = String(iso).split("-");
    if (parts.length !== 3) return iso;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function localTimeStr() {
    return new Date().toTimeString().slice(0, 8);
  }

  function makeUuid() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function getPath(obj, path) {
    return path.split(".").reduce((o, k) => (o ? o[k] : undefined), obj);
  }

  function setPath(obj, path, value) {
    const parts = path.split(".");
    let cur = obj;
    for (let i = 0; i < parts.length - 1; i++) cur = cur[parts[i]];
    cur[parts[parts.length - 1]] = value;
  }

  // ---------- Default data ----------

  function defaultState() {
    const today = new Date();
    const issue = isoDate(today);
    return {
      docType: "standard",
      format: "emerald",
      noteMode: "standard",
      invoiceNumber: `INV-${today.getFullYear()}-0001`,
      subject: "Supply of IT services & software licences / توريد خدمات تقنية وتراخيص برمجية",
      poNumber: "PO-2026-0447",
      issueDate: issue,
      dueDate: addDaysISO(issue, 14),
      refInvoice: "",
      refDate: "",
      reason: "",
      notes: "Thank you for your business. Please quote the document number in any correspondence.\nشكراً لتعاملكم معنا، ويرجى ذكر رقم المستند عند المراسلة.",
      seller: {
        nameAr: "شركة النور للتجارة",
        nameEn: "Al Noor Trading Co.",
        addrAr: "طريق الملك فهد، الرياض 12211، المملكة العربية السعودية",
        addrEn: "King Fahd Road, Riyadh 12211, Saudi Arabia",
        vat: "310123456700003",
        cr: "1010123456",
        phone: "+966 55 123 4567",
        email: "billing@alnoor.example",
        bankName: "Al Rajhi Bank",
        bankAccName: "Al Noor Trading Co.",
        bankAccount: "608010167519",
        iban: "SA03 8000 0000 6080 1016 7519",
        swift: "RJHISARI",
        logo: "",
      },
      buyer: {
        nameAr: "شركة الأمل للتجارة",
        nameEn: "Al Amal Trading Co.",
        addrAr: "شارع التحلية، جدة 23434، المملكة العربية السعودية",
        addrEn: "Tahlia Street, Jeddah 23434, Saudi Arabia",
        vat: "311223344500003",
        cr: "4030123456",
      },
      items: [
        { desc: "IT consulting – website development / استشارات تقنية – تطوير موقع إلكتروني", qty: 1, price: 12000, discount: 0, vat: "S" },
        { desc: "Annual software licence / ترخيص برمجي سنوي", qty: 3, price: 1500, discount: 250, vat: "S" },
        { desc: "Staff training workshop / ورشة تدريب الموظفين", qty: 2, price: 800, discount: 0, vat: "S" },
      ],
    };
  }

  function normalizeItem(it) {
    const vat = it && VAT_RATES[it.vat] !== undefined ? it.vat : "S";
    return {
      desc: it && typeof it.desc === "string" ? it.desc : "",
      qty: it && Number.isFinite(Number(it.qty)) && Number(it.qty) >= 0 ? Number(it.qty) : 1,
      price: it && Number.isFinite(Number(it.price)) && Number(it.price) >= 0 ? Number(it.price) : 0,
      discount: it && Number.isFinite(Number(it.discount)) && Number(it.discount) >= 0 ? Number(it.discount) : 0,
      vat,
    };
  }

  function loadState() {
    const def = defaultState();
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return def;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== "object") return def;
      const out = { ...def };
      for (const key of ["docType", "format", "noteMode", "invoiceNumber", "subject", "poNumber", "refInvoice", "refDate", "reason", "issueDate", "dueDate", "notes"]) {
        if (typeof saved[key] === "string") out[key] = saved[key];
      }
      if (!DOC_CONFIG[out.docType]) out.docType = "standard";
      if (!FORMATS[out.format]) out.format = "emerald";
      if (out.noteMode !== "simplified") out.noteMode = "standard";
      for (const part of ["seller", "buyer"]) {
        if (saved[part] && typeof saved[part] === "object") {
          for (const key of Object.keys(def[part])) {
            if (typeof saved[part][key] === "string") out[part][key] = saved[part][key];
          }
        }
      }
      if (Array.isArray(saved.items)) out.items = saved.items.slice(0, 60).map(normalizeItem);
      return out;
    } catch (_) {
      return def;
    }
  }

  let state = loadState();

  let saveTimer = null;
  function saveDraft() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(state));
      } catch (_) {
        /* storage full or unavailable — ignore */
      }
    }, 250);
  }

  // ---------- Calculations ----------

  function computeTotals(items) {
    let gross = 0;
    let discount = 0;
    let taxable = 0;
    let vat = 0;

    const lines = items.map((it) => {
      const qty = num(it.qty);
      const price = num(it.price);
      const g = round2(qty * price);
      const d = Math.min(round2(num(it.discount)), g);
      const net = round2(g - d);
      const rate = VAT_RATES[it.vat] !== undefined ? VAT_RATES[it.vat] : VAT_RATES.S;
      const v = round2(net * rate);
      gross += g;
      discount += d;
      taxable += net;
      vat += v;
      return { ...it, qty, price, discount: d, net, rate, vatAmount: v, total: round2(net + v) };
    });

    gross = round2(gross);
    discount = round2(discount);
    taxable = round2(taxable);
    vat = round2(vat);
    return { lines, gross, discount, taxable, vat, grand: round2(taxable + vat) };
  }

  // ---------- Amount in words (English) ----------

  const ONES = [
    "Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
    "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
  ];
  const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  function chunkToWords(n) {
    const out = [];
    const h = Math.floor(n / 100);
    const rem = n % 100;
    if (h) out.push(ONES[h] + " Hundred");
    if (rem) {
      if (rem < 20) out.push(ONES[rem]);
      else {
        const t = Math.floor(rem / 10);
        const o = rem % 10;
        out.push(TENS[t] + (o ? "-" + ONES[o] : ""));
      }
    }
    return out.join(" ");
  }

  function intToWords(n) {
    if (n === 0) return "Zero";
    const scales = ["", "Thousand", "Million", "Billion"];
    const parts = [];
    let i = 0;
    while (n > 0 && i < scales.length) {
      const chunk = n % 1000;
      if (chunk) parts.unshift(chunkToWords(chunk) + (scales[i] ? " " + scales[i] : ""));
      n = Math.floor(n / 1000);
      i++;
    }
    return parts.join(" ");
  }

  function amountInWords(amount) {
    if (!Number.isFinite(amount) || amount < 0) return "";
    if (amount >= 1e12) return `${money(amount)} Saudi Riyals Only`;
    const halalasTotal = Math.round(amount * 100);
    const riyals = Math.floor(halalasTotal / 100);
    const halalas = halalasTotal % 100;
    const rWords = `${intToWords(riyals)} Saudi Riyal${riyals === 1 ? "" : "s"}`;
    const hWords = `${intToWords(halalas)} Halala${halalas === 1 ? "" : "s"}`;
    return `${rWords} and ${hWords} Only`;
  }

  // ---------- ZATCA QR code (TLV → Base64 → QR) ----------

  if (typeof qrcode === "function") {
    // The library's default byte encoder is Latin-1; use UTF-8 so Arabic names encode correctly
    qrcode.stringToBytes = (s) => Array.from(new TextEncoder().encode(s));
  }

  function qrTimestamp(issueDate) {
    const now = new Date();
    let d = now;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(issueDate || "");
    if (m) {
      d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), now.getHours(), now.getMinutes(), now.getSeconds());
    }
    return d.toISOString().slice(0, 19) + "Z";
  }

  function tlvField(tag, value) {
    const bytes = new TextEncoder().encode(String(value));
    const len = Math.min(bytes.length, 255);
    const out = new Uint8Array(2 + len);
    out[0] = tag;
    out[1] = len;
    out.set(bytes.subarray(0, len), 2);
    return out;
  }

  function buildZatcaPayload({ sellerName, vatNumber, timestamp, totalWithVat, vatTotal }) {
    const fields = [
      tlvField(1, sellerName),
      tlvField(2, vatNumber),
      tlvField(3, timestamp),
      tlvField(4, totalWithVat),
      tlvField(5, vatTotal),
    ];
    const size = fields.reduce((n, f) => n + f.length, 0);
    const all = new Uint8Array(size);
    let offset = 0;
    for (const f of fields) {
      all.set(f, offset);
      offset += f.length;
    }
    let binary = "";
    for (let i = 0; i < all.length; i++) binary += String.fromCharCode(all[i]);
    return btoa(binary);
  }

  function getZatcaPayload(totals) {
    const sellerVat = state.seller.vat.trim();
    if (!sellerVat) return null;
    try {
      return buildZatcaPayload({
        sellerName: state.seller.nameAr.trim() || state.seller.nameEn.trim() || "Seller",
        vatNumber: sellerVat,
        timestamp: qrTimestamp(state.issueDate),
        totalWithVat: totals.grand.toFixed(2),
        vatTotal: totals.vat.toFixed(2),
      });
    } catch (_) {
      return null;
    }
  }

  // ---------- Paper rendering ----------

  function makeMonogram(nameEn, nameAr) {
    const en = String(nameEn || "").trim();
    if (en) {
      const words = en.split(/\s+/).filter(Boolean);
      if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
      return words[0].slice(0, 2).toUpperCase();
    }
    const ar = String(nameAr || "").trim();
    return ar ? ar.slice(0, 2) : "SAR";
  }

  function fmtQty(q) {
    if (!Number.isFinite(q)) return "0";
    return Number.isInteger(q) ? q.toLocaleString("en-US") : String(round2(q));
  }

  function partyBlock(headEn, headAr, d) {
    return `
      <div class="p-party">
        <div class="p-party-head"><span>${esc(headEn)}</span><span dir="rtl">${esc(headAr)}</span></div>
        <div class="p-party-body">
          ${d.nameEn ? `<div class="party-name-en">${esc(d.nameEn)}</div>` : ""}
          ${d.nameAr ? `<div class="party-name-ar" dir="rtl">${esc(d.nameAr)}</div>` : ""}
          ${d.addrEn ? `<div class="party-line">${nl2br(d.addrEn)}</div>` : ""}
          ${d.addrAr ? `<div class="party-line ar" dir="rtl">${nl2br(d.addrAr)}</div>` : ""}
          ${d.vat || d.cr ? `
            <div class="party-ids">
              ${d.vat ? `<div class="id-row"><span>VAT No. / الرقم الضريبي</span><b dir="ltr">${esc(d.vat)}</b></div>` : ""}
              ${d.cr ? `<div class="id-row"><span>CR No. / السجل التجاري</span><b dir="ltr">${esc(d.cr)}</b></div>` : ""}
            </div>` : ""}
        </div>
      </div>`;
  }

  function buildQrBlock(totals) {
    const caption = `
      <div class="qr-text">
        <b>E-Invoice QR</b>
        <span dir="rtl">رمز الفاتورة الإلكترونية</span>
        <small>Scan to read the invoice data encoded per ZATCA requirements.</small>
      </div>`;
    if (!state.seller.vat.trim()) {
      return `<div class="p-qr"><div class="qr-placeholder">Add the seller VAT number to generate the QR code</div>${caption}</div>`;
    }
    if (typeof qrcode !== "function") {
      return `<div class="p-qr"><div class="qr-placeholder">QR library not loaded</div>${caption}</div>`;
    }
    const payload = getZatcaPayload(totals);
    if (!payload) {
      return `<div class="p-qr"><div class="qr-placeholder">QR could not be generated</div>${caption}</div>`;
    }
    try {
      const qr = qrcode(0, "M");
      qr.addData(payload, "Byte");
      qr.make();
      const svg = qr.createSvgTag({
        cellSize: 4,
        margin: 0,
        scalable: true,
        alt: { text: "ZATCA e-invoice QR code" },
      });
      return `<div class="p-qr"><div class="qr-box" data-payload="${esc(payload)}">${svg}</div>${caption}</div>`;
    } catch (_) {
      return `<div class="p-qr"><div class="qr-placeholder">QR could not be generated</div>${caption}</div>`;
    }
  }

  function buildBankBlock() {
    const b = state.seller;
    const fields = [
      { k: "Bank Name", ar: "اسم البنك", v: b.bankName.trim() },
      { k: "Account Name", ar: "اسم صاحب الحساب", v: b.bankAccName.trim() },
      { k: "Account No.", ar: "رقم الحساب", v: b.bankAccount.trim(), ltr: true },
      { k: "SWIFT / BIC", ar: "رمز السويفت", v: b.swift.trim(), ltr: true },
      { k: "IBAN", ar: "رقم الآيبان", v: b.iban.trim(), ltr: true, wide: true },
    ].filter((f) => f.v);
    if (!fields.length) return "";
    return `
      <section class="p-bank">
        <div class="p-bank-head"><span>Bank Account Details</span><span dir="rtl">بيانات الحساب البنكي</span></div>
        <div class="p-bank-grid">
          ${fields.map((f) => `
            <div${f.wide ? ' class="wide"' : ""}>
              <span class="k">${esc(f.k)} <em>${esc(f.ar)}</em></span>
              <span class="v${f.ltr ? " ltr" : ""}"${f.ltr ? ' dir="ltr"' : ""}>${esc(f.v)}</span>
            </div>`).join("")}
        </div>
      </section>`;
  }

  function buildInvoiceHtml() {
    const s = state;
    const cfg = activeConfig();
    const kind = cfg.kind;
    const isDelivery = kind === "delivery";
    const isQuotation = kind === "quotation";
    const isProforma = kind === "proforma";
    const isCredit = kind === "credit";
    const isDebit = kind === "debit";
    const isNote = isCredit || isDebit;
    const isTaxDoc = kind === "invoice" || isNote;
    const t = computeTotals(s.items);
    const seller = s.seller;
    const buyer = s.buyer;

    const sellerNameAr = seller.nameAr.trim();
    const sellerNameEn = seller.nameEn.trim();
    const sellerVat = seller.vat.trim();
    const sellerCr = seller.cr.trim();
    const monogram = makeMonogram(sellerNameEn, sellerNameAr);

    const contactBits = [
      sellerCr ? `CR ${sellerCr}` : "",
      seller.phone.trim(),
      seller.email.trim(),
    ].filter(Boolean);

    const logoHtml = seller.logo
      ? `<div class="p-logo"><img src="${esc(seller.logo)}" alt="Company logo"></div>`
      : `<div class="p-logo monogram" aria-hidden="true">${esc(monogram)}</div>`;

    const buyerHasAny = [buyer.nameAr, buyer.nameEn, buyer.addrAr, buyer.addrEn, buyer.vat, buyer.cr]
      .some((v) => v.trim());
    const bNameEn = buyerHasAny ? buyer.nameEn.trim() : "Cash Customer";
    const bNameAr = buyerHasAny ? buyer.nameAr.trim() : "عميل نقدي";

    // --- Meta strip ---
    // PO No. / Doc. No. appears at the top of every document type
    const poValue = s.poNumber.trim() || "—";
    const poCell = { en: "PO No. / Doc. No.", ar: "رقم أمر الشراء / رقم المستند", v: poValue };
    let meta;
    if (isDelivery) {
      meta = [
        { en: "Delivery Note No.", ar: "رقم سند التسليم", v: s.invoiceNumber.trim() || "—" },
        { en: "Issue Date", ar: "تاريخ الإصدار", v: fmtDate(s.issueDate) },
        poCell,
      ];
    } else if (isQuotation) {
      meta = [
        { en: "Quotation No.", ar: "رقم العرض", v: s.invoiceNumber.trim() || "—" },
        { en: "Issue Date", ar: "تاريخ الإصدار", v: fmtDate(s.issueDate) },
        poCell,
        { en: "Valid Until", ar: "صالح حتى", v: fmtDate(s.dueDate) },
      ];
    } else if (isProforma) {
      meta = [
        { en: "Proforma No.", ar: "رقم الفاتورة الأولية", v: s.invoiceNumber.trim() || "—" },
        { en: "Issue Date", ar: "تاريخ الإصدار", v: fmtDate(s.issueDate) },
        poCell,
        { en: "Valid Until", ar: "صالح حتى", v: fmtDate(s.dueDate) },
      ];
    } else if (isNote) {
      meta = [
        { en: cfg.metaEn, ar: cfg.metaAr, v: s.invoiceNumber.trim() || "—" },
        { en: "Issue Date", ar: "تاريخ الإصدار", v: fmtDate(s.issueDate) },
        poCell,
        { en: "Reference Invoice", ar: "الفاتورة المرجعية", v: s.refInvoice.trim() || "—" },
        { en: "Original Invoice Date", ar: "تاريخ الفاتورة الأصلية", v: s.refDate ? fmtDate(s.refDate) : "—" },
      ];
    } else {
      meta = [
        { en: "Invoice No.", ar: "رقم الفاتورة", v: s.invoiceNumber.trim() || "—" },
        { en: "Issue Date", ar: "تاريخ الإصدار", v: fmtDate(s.issueDate) },
        poCell,
        { en: "Due Date", ar: "تاريخ الاستحقاق", v: fmtDate(s.dueDate) },
      ];
    }
    const metaClass = meta.length === 3 ? " cols3" : isNote ? " notes-meta" : "";
    const metaHtml = `
      <section class="p-meta${metaClass}">
        ${meta.map((m) => `<div><span class="k">${esc(m.en)} <em>${esc(m.ar)}</em></span><span class="v">${esc(m.v)}</span></div>`).join("")}
      </section>`;

    // --- Subject / Project (all document types) ---
    const subjectText = s.subject.trim();
    const subjectHtml = subjectText
      ? `
        <div class="p-subject">
          <span class="k">Subject / Project <em>الموضوع / المشروع</em></span>
          <span class="v" dir="auto">${esc(subjectText)}</span>
        </div>`
      : "";

    // --- Reason for issuance (credit / debit notes) ---
    const reasonText = s.reason.trim();
    const reasonHtml = isNote && reasonText
      ? `
        <div class="p-reason">
          <span class="k">Reason for Issuance <em>سبب الإصدار</em></span>
          <span class="v">${esc(reasonText)}</span>
        </div>`
      : "";

    // --- Line items table ---
    let itemsHtml;
    if (isDelivery) {
      const rows = t.lines.length
        ? t.lines.map((ln, i) => `
            <tr>
              <td class="c">${i + 1}</td>
              <td class="desc" dir="auto">${esc(ln.desc || "—")}</td>
              <td class="n">${esc(fmtQty(ln.qty))}</td>
            </tr>`).join("")
        : `<tr><td colspan="3" class="empty-row">No line items yet — add items from the editor.<br><span dir="rtl">أضف الأصناف من المحرر</span></td></tr>`;
      itemsHtml = `
        <table class="p-items p-items-delivery">
          <colgroup><col class="c-no" /><col /><col class="c-qty2" /></colgroup>
          <thead>
            <tr>
              <th class="c">#<small>م</small></th>
              <th>Description<small>وصف السلعة أو الخدمة</small></th>
              <th class="n">Qty<small>الكمية</small></th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>`;
    } else {
      const rows = t.lines.length
        ? t.lines.map((ln, i) => `
            <tr>
              <td class="c">${i + 1}</td>
              <td class="desc" dir="auto">${esc(ln.desc || "—")}</td>
              <td class="n">${esc(fmtQty(ln.qty))}</td>
              <td class="n">${money(ln.price)}</td>
              <td class="n">${money(ln.discount)}</td>
              <td class="n">${money(ln.net)}</td>
              <td class="c">${esc(VAT_LABELS[ln.vat] ?? VAT_LABELS.S)}</td>
              <td class="n">${money(ln.vatAmount)}</td>
              <td class="n strong">${money(ln.total)}</td>
            </tr>`).join("")
        : `<tr><td colspan="9" class="empty-row">No line items yet — add items from the editor.<br><span dir="rtl">أضف بنود الفاتورة من المحرر</span></td></tr>`;
      itemsHtml = `
        <table class="p-items">
          <colgroup>
            <col class="c-no" /><col /><col class="c-qty" /><col class="c-price" /><col class="c-disc" />
            <col class="c-net" /><col class="c-rate" /><col class="c-vat" /><col class="c-tot" />
          </colgroup>
          <thead>
            <tr>
              <th class="c">#<small>م</small></th>
              <th>Description<small>وصف السلعة أو الخدمة</small></th>
              <th class="n">Qty<small>الكمية</small></th>
              <th class="n">Unit Price<small>سعر الوحدة</small></th>
              <th class="n">Discount<small>الخصم</small></th>
              <th class="n">Amount<small>المبلغ قبل الضريبة</small></th>
              <th class="c">VAT<small>الضريبة</small></th>
              <th class="n">VAT Amount<small>مبلغ الضريبة</small></th>
              <th class="n">Total<small>الإجمالي شامل الضريبة</small></th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>`;
    }

    // --- Summary / totals ---
    const words = amountInWords(t.grand) || "—";
    const grandLabel = isCredit
      ? ["Credit Note Total (incl. VAT)", "إجمالي الإشعار الدائن شامل ضريبة القيمة المضافة"]
      : isDebit
        ? ["Debit Note Total (incl. VAT)", "إجمالي الإشعار المدين شامل ضريبة القيمة المضافة"]
        : ["Total (incl. VAT)", "الإجمالي شامل ضريبة القيمة المضافة"];
    let bodyHtml;
    if (isDelivery) {
      const sumQty = t.lines.reduce((n, ln) => n + ln.qty, 0);
      bodyHtml = `
        <div class="p-dnote-total">
          <span>Total items / إجمالي الأصناف <b>${t.lines.length}</b></span>
          <span>Total quantity / إجمالي الكمية <b>${esc(fmtQty(Math.round(sumQty * 10000) / 10000))}</b></span>
        </div>`;
    } else {
      const notTaxHtml = isProforma
        ? `<div class="p-notax">
            <b>Proforma Invoice — not a tax invoice</b>
            <span dir="rtl">لا تُعد هذه الوثيقة فاتورة ضريبية ولا يجوز الاستناد إليها لأغراض ضريبة القيمة المضافة</span>
            <small>This document is an estimate for confirmation only. A ZATCA-compliant tax invoice with a QR code is issued on supply.</small>
          </div>`
        : "";
      const leftHtml = isTaxDoc
        ? `<div class="p-left">
            <div class="p-words"><span class="k">Amount in Words <em>المبلغ كتابةً</em></span><div class="v">${esc(words)}</div></div>
            ${buildQrBlock(t)}
          </div>`
        : `<div class="p-left">
            <div class="p-words"><span class="k">Amount in Words <em>المبلغ كتابةً</em></span><div class="v">${esc(words)}</div></div>
            ${notTaxHtml}
          </div>`;
      bodyHtml = `
        <div class="p-summary">
          ${leftHtml}
          <div class="p-totals-wrap">
            <div class="p-currency">All amounts in Saudi Riyals (SAR) · جميع المبالغ بالريال السعودي</div>
            <table class="p-totals">
              <tr><td>Subtotal<small>الإجمالي قبل الضريبة</small></td><td>${money(t.gross)}</td></tr>
              <tr><td>Discount<small>الخصم</small></td><td>${money(t.discount)}</td></tr>
              <tr><td>Taxable Amount<small>المبلغ الخاضع للضريبة</small></td><td>${money(t.taxable)}</td></tr>
              <tr><td>VAT Total<small>إجمالي ضريبة القيمة المضافة</small></td><td>${money(t.vat)}</td></tr>
              <tr class="grand"><td>${esc(grandLabel[0])}<small>${esc(grandLabel[1])}</small></td><td>SAR ${money(t.grand)}</td></tr>
            </table>
          </div>
        </div>`;
    }

    // --- Signature lines (non-tax documents) ---
    let signsHtml = "";
    if (isQuotation || isProforma || isDelivery) {
      const roles = isDelivery
        ? [["Delivered by", "سلّم بواسطة", "Name &amp; signature / الاسم والتوقيع"], ["Received by", "استلم المستلم", "Name, signature &amp; date / الاسم والتوقيع والتاريخ"]]
        : [["Prepared by", "أعدت بواسطة", "Name &amp; signature / الاسم والتوقيع"], ["Customer acceptance", "موافقة العميل", "Name, signature &amp; date / الاسم والتوقيع والتاريخ"]];
      signsHtml = `
        <section class="p-signs">
          ${roles.map(([en, ar, hint]) => `
            <div class="p-sign">
              <div class="sign-role">${en} <span dir="rtl">${ar}</span></div>
              <div class="sign-line"></div>
              <div class="sign-hint">${hint}</div>
            </div>`).join("")}
        </section>`;
    }

    const notesHtml = s.notes.trim()
      ? `<div class="p-notes"><span class="k">Notes <em>ملاحظات</em></span><div class="v">${nl2br(s.notes.trim())}</div></div>`
      : "";

    const bankHtml = isDelivery ? "" : buildBankBlock();

    let footAr;
    let footEn;
    if (isDelivery) {
      footAr = "يقر المستلم باستلام الأصناف المذكورة أعلاه بالكميات الموضحة";
      footEn = "The recipient acknowledges receipt of the items listed above in the quantities shown.";
    } else if (isQuotation) {
      footAr = "هذا العرض ساري المفعول حتى التاريخ المحدد أعلاه، والأسعار بالريال السعودي وتشمل ضريبة القيمة المضافة الموضحة";
      footEn = "This quotation is valid until the date stated above. Prices are in Saudi Riyals and include the VAT shown.";
    } else if (isProforma) {
      footAr = "هذه فاتورة أولية وليست فاتورة ضريبية، وهي صالحة حتى التاريخ المحدد أعلاه وتخضع للتأكيد";
      footEn = "This proforma invoice is not a tax invoice. It is valid until the date stated above and is subject to confirmation.";
    } else if (isCredit) {
      footAr = "صدر هذا الإشعار الدائن وفقاً لنظام ضريبة القيمة المضافة ولائحته التنفيذية في المملكة العربية السعودية، ويُخفض قيمة الفاتورة الضريبية المرجعية";
      footEn = "This credit note is issued in accordance with the VAT Law and its Implementing Regulations of the Kingdom of Saudi Arabia and reduces the value of the referenced tax invoice.";
    } else if (isDebit) {
      footAr = "صدر هذا الإشعار المدين وفقاً لنظام ضريبة القيمة المضافة ولائحته التنفيذية في المملكة العربية السعودية، ويزيد قيمة الفاتورة الضريبية المرجعية";
      footEn = "This debit note is issued in accordance with the VAT Law and its Implementing Regulations of the Kingdom of Saudi Arabia and increases the value of the referenced tax invoice.";
    } else {
      footAr = "صدرت هذه الفاتورة الضريبية وفقاً لنظام ضريبة القيمة المضافة ولائحته التنفيذية في المملكة العربية السعودية";
      footEn = "Issued in accordance with the VAT Law and its Implementing Regulations of the Kingdom of Saudi Arabia";
    }

    return `
      <header class="p-head">
        <div class="p-brand">
          ${logoHtml}
          <div class="p-names">
            ${sellerNameAr ? `<div class="p-name-ar" dir="rtl">${esc(sellerNameAr)}</div>` : ""}
            ${sellerNameEn ? `<div class="p-name-en">${esc(sellerNameEn)}</div>` : ""}
            ${contactBits.length ? `<div class="p-contact">${esc(contactBits.join("  ·  "))}</div>` : ""}
          </div>
        </div>
        <div class="p-title">
          <div class="p-title-ar" dir="rtl">${cfg.titleAr}</div>
          <div class="p-title-en">${cfg.titleEn}</div>
        </div>
      </header>

      ${metaHtml}
      ${subjectHtml}
      ${reasonHtml}

      <section class="p-parties">
        ${partyBlock("Seller", "البائع", {
          nameEn: sellerNameEn,
          nameAr: sellerNameAr,
          addrEn: seller.addrEn.trim(),
          addrAr: seller.addrAr.trim(),
          vat: sellerVat,
          cr: sellerCr,
        })}
        ${partyBlock("Buyer", "المشتري", {
          nameEn: bNameEn,
          nameAr: bNameAr,
          addrEn: buyer.addrEn.trim(),
          addrAr: buyer.addrAr.trim(),
          vat: buyer.vat.trim(),
          cr: buyer.cr.trim(),
        })}
      </section>

      ${itemsHtml}

      ${bodyHtml}

      ${signsHtml}

      ${notesHtml}

      ${bankHtml}

      <footer class="p-foot">
        <div dir="rtl">${footAr}</div>
        <div>${footEn}</div>
      </footer>`;
  }

  function fitPaper() {
    const wrap = $("preview-wrap");
    const stage = $("paper-stage");
    const paper = $("paper");
    const cs = getComputedStyle(wrap);
    const avail = wrap.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const naturalW = paper.offsetWidth || 794;
    const naturalH = paper.offsetHeight || 1123;
    const scale = Math.max(0.25, Math.min(1, avail / naturalW));
    stage.style.width = naturalW + "px";
    stage.style.transform = `scale(${scale})`;
    stage.style.height = Math.round(naturalH * scale) + "px";
  }

  function renderPreview() {
    const paper = $("paper");
    paper.dataset.format = FORMATS[state.format] ? state.format : "emerald";
    paper.innerHTML = buildInvoiceHtml();
    fitPaper();
  }

  // ---------- Items editor ----------

  function renderItemsEditor() {
    const wrap = $("items-editor");
    if (!state.items.length) {
      wrap.innerHTML = `<p class="items-empty">No items yet. Add your first line item below.</p>`;
      return;
    }
    wrap.innerHTML = state.items.map((it, i) => `
      <div class="item-row" data-index="${i}">
        <div class="item-top">
          <span class="item-num">${i + 1}</span>
          <input type="text" class="item-desc" data-field="desc" placeholder="Description / وصف السلعة أو الخدمة" maxlength="160" value="${esc(it.desc)}" />
          <button type="button" class="icon-btn item-remove" title="Remove item" aria-label="Remove item ${i + 1}">✕</button>
        </div>
        <div class="item-grid">
          <label>Qty<input type="number" data-field="qty" min="0" step="any" value="${esc(it.qty)}" /></label>
          <label>Unit price<input type="number" data-field="price" min="0" step="0.01" value="${esc(it.price)}" /></label>
          <label>Discount<input type="number" data-field="discount" min="0" step="0.01" value="${esc(it.discount)}" /></label>
          <label>VAT
            <select data-field="vat">
              <option value="S"${it.vat === "S" ? " selected" : ""}>15%</option>
              <option value="Z"${it.vat === "Z" ? " selected" : ""}>0% zero-rated</option>
              <option value="E"${it.vat === "E" ? " selected" : ""}>Exempt</option>
            </select>
          </label>
        </div>
        <div class="item-foot">Line total (incl. VAT): <b data-badge="${i}"></b></div>
      </div>`).join("");
    updateItemBadges();
  }

  function updateItemBadges() {
    const t = computeTotals(state.items);
    document.querySelectorAll("[data-badge]").forEach((badge) => {
      const line = t.lines[Number(badge.dataset.badge)];
      badge.textContent = line ? `SAR ${money(line.total)}` : "";
    });
  }

  // ---------- VAT validation ----------

  const VAT_RE = /^3\d{13}3$/;

  function markVat(inputId, hintId, helperText) {
    const input = $(inputId);
    const hint = $(hintId);
    const v = input.value.trim();
    const invalid = v !== "" && !VAT_RE.test(v);
    input.classList.toggle("invalid", invalid);
    hint.classList.toggle("err", invalid);
    hint.textContent = invalid ? "Invalid VAT number — must be 15 digits, starting and ending with 3" : helperText;
  }

  function validateVats() {
    markVat("f-seller-vat", "hint-seller-vat", "15 digits — starts and ends with 3");
    markVat("f-buyer-vat", "hint-buyer-vat", "Optional — needed on standard invoices to VAT-registered buyers");
    markIban();
    markReason();
  }

  // ---------- IBAN validation (ISO 13616 / mod-97) ----------

  function ibanValid(raw) {
    const v = String(raw || "").replace(/\s+/g, "").toUpperCase();
    if (!/^SA\d{22}$/.test(v)) return false;
    const rearranged = v.slice(4) + v.slice(0, 4);
    let rem = 0;
    for (let i = 0; i < rearranged.length; i++) {
      const c = rearranged.charCodeAt(i);
      if (c >= 48 && c <= 57) rem = (rem * 10 + (c - 48)) % 97;
      else rem = (rem * 100 + (c - 55)) % 97;
    }
    return rem === 1;
  }

  function markIban() {
    const input = $("f-seller-iban");
    const hint = $("hint-seller-iban");
    const v = input.value.trim();
    const valid = v !== "" && ibanValid(v);
    const invalid = v !== "" && !valid;
    input.classList.toggle("invalid", invalid);
    hint.classList.toggle("err", invalid);
    hint.classList.toggle("ok", valid);
    hint.textContent = invalid
      ? "Invalid Saudi IBAN — must be SA + 22 digits with valid check digits"
      : valid
        ? "Valid Saudi IBAN ✓ — exported as PayeeFinancialAccount/ID"
        : "Saudi IBAN — SA followed by 22 digits (optional)";
  }

  function markReason() {
    const cfg = activeConfig();
    const isNote = cfg.kind === "credit" || cfg.kind === "debit";
    const input = $("f-reason");
    const hint = $("hint-reason");
    if (!isNote) {
      input.classList.remove("invalid");
      hint.classList.remove("err");
      hint.textContent = "Required on credit / debit notes — exported as the reason for issuance (max 127 characters)";
      return;
    }
    const v = input.value.trim();
    const left = 127 - input.value.length;
    input.classList.toggle("invalid", !v);
    hint.classList.toggle("err", !v);
    hint.textContent = v
      ? `Reason for issuance — sent to ZATCA in PaymentMeans/InstructionNote (${left} characters left)`
      : "Required on credit / debit notes — ZATCA rule BR-KSA-17 requires the reason for issuance";
  }

  // ---------- Dynamic labels / buttons per document type ----------

  function updateDynamicUi() {
    const cfg = activeConfig();
    $("details-title-en").textContent = cfg.detailsEn;
    $("details-title-ar").textContent = cfg.detailsAr;
    $("lbl-number").textContent = cfg.numberLabel;
    $("lbl-due").textContent = cfg.dueLabel;

    const isNote = cfg.kind === "credit" || cfg.kind === "debit";
    $("note-extra").hidden = !isNote;

    const xmlBtn = $("xml-btn");
    const blocked = cfg.kind === "quotation" || cfg.kind === "proforma";
    xmlBtn.disabled = blocked;
    xmlBtn.title = blocked
      ? "Quotations and proforma invoices are print-only — XML export is available for tax invoices, credit / debit notes and delivery notes"
      : "Export UBL 2.1 XML";
  }

  // ---------- Logo ----------

  function syncLogoUi() {
    const hasLogo = !!state.seller.logo;
    $("logo-status").textContent = hasLogo ? "Logo uploaded" : "No logo — monogram is used";
    $("logo-remove").hidden = !hasLogo;
  }

  $("f-logo").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const maxW = 360;
          const maxH = 240;
          const scale = Math.min(1, maxW / img.width, maxH / img.height);
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          canvas.getContext("2d").drawImage(img, 0, 0, w, h);
          state.seller.logo = canvas.toDataURL("image/png");
        } catch (_) {
          state.seller.logo = String(reader.result || "");
        }
        syncLogoUi();
        renderPreview();
        saveDraft();
      };
      img.onerror = () => {
        state.seller.logo = String(reader.result || "");
        syncLogoUi();
        renderPreview();
        saveDraft();
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  });

  $("logo-remove").addEventListener("click", () => {
    state.seller.logo = "";
    syncLogoUi();
    renderPreview();
    saveDraft();
  });

  // ---------- Editor bindings ----------

  function syncStaticFields() {
    document.querySelectorAll("[data-bind]").forEach((el) => {
      const value = getPath(state, el.dataset.bind);
      el.value = typeof value === "string" ? value : "";
    });
    document.querySelectorAll('input[name="docType"]').forEach((r) => {
      r.checked = r.value === state.docType;
    });
    document.querySelectorAll('input[name="format"]').forEach((r) => {
      r.checked = r.value === state.format;
    });
    document.querySelectorAll('input[name="noteMode"]').forEach((r) => {
      r.checked = r.value === state.noteMode;
    });
  }

  function handleEditorInput(e) {
    const el = e.target;
    if (!el || !el.dataset) return;

    if (el.name === "docType" && el.type === "radio") {
      if (!el.checked) return;
      const prev = state.docType;
      state.docType = DOC_CONFIG[el.value] ? el.value : "standard";
      // Keep auto-generated reference numbers in step with the document type
      // (e.g. INV-2026-0001 ↔ QT-2026-0001 ↔ DN-2026-0001). Custom numbers are left alone.
      const prevPrefix = (DOC_CONFIG[prev] || DOC_CONFIG.standard).prefix;
      const nextPrefix = DOC_CONFIG[state.docType].prefix;
      if (prevPrefix !== nextPrefix) {
        const m = new RegExp(`^(${DOC_PREFIXES.join("|")})-(.+)$`).exec(state.invoiceNumber.trim());
        if (m && m[1] === prevPrefix) {
          state.invoiceNumber = `${nextPrefix}-${m[2]}`;
          $("f-number").value = state.invoiceNumber;
        }
      }
      updateDynamicUi();
    } else if (el.name === "format" && el.type === "radio") {
      if (!el.checked) return;
      state.format = FORMATS[el.value] ? el.value : "emerald";
    } else if (el.name === "noteMode" && el.type === "radio") {
      if (!el.checked) return;
      state.noteMode = el.value === "simplified" ? "simplified" : "standard";
      updateDynamicUi();
    } else if (el.dataset.bind) {
      setPath(state, el.dataset.bind, el.value);
    } else if (el.dataset.field) {
      const row = el.closest(".item-row");
      if (!row) return;
      const item = state.items[Number(row.dataset.index)];
      if (!item) return;
      const field = el.dataset.field;
      if (field === "desc") item.desc = el.value;
      else if (field === "vat") item.vat = VAT_RATES[el.value] !== undefined ? el.value : "S";
      else item[field] = num(el.value);
      updateItemBadges();
    } else {
      return;
    }

    validateVats();
    renderPreview();
    saveDraft();
  }

  const editor = $("editor");
  editor.addEventListener("input", handleEditorInput);
  editor.addEventListener("change", handleEditorInput);

  $("items-editor").addEventListener("click", (e) => {
    const btn = e.target.closest(".item-remove");
    if (!btn) return;
    const row = btn.closest(".item-row");
    if (!row) return;
    const idx = Number(row.dataset.index);
    if (!Number.isInteger(idx) || idx < 0 || idx >= state.items.length) return;
    state.items.splice(idx, 1);
    renderItemsEditor();
    renderPreview();
    saveDraft();
  });

  $("add-item").addEventListener("click", () => {
    state.items.push({ desc: "", qty: 1, price: 0, discount: 0, vat: "S" });
    renderItemsEditor();
    const rows = document.querySelectorAll(".item-row");
    const last = rows[rows.length - 1];
    const descInput = last && last.querySelector(".item-desc");
    if (descInput) descInput.focus();
    renderPreview();
    saveDraft();
  });

  // ---------- UBL 2.1 XML export ----------

  function parseAddress(addrEn, addrAr) {
    let s = String(addrEn || addrAr || "").trim();
    let postal = "00000";
    const pm = s.match(/\b(\d{5})\b/);
    if (pm) {
      postal = pm[1];
      s = s.replace(pm[0], " ");
    }
    s = s
      .replace(/\b(kingdom\s+of\s+saudi\s+arabia|saudi\s+arabia|k\.?s\.?a\.?)\b/gi, " ")
      .replace(/المملكة\s+العربية\s+السعودية|السعودية/g, " ");

    const parts = s.split(/[،,]/).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
    let building = "0000";
    let plot = "0000";
    const rest = [];
    for (const part of parts) {
      const bm = part.match(/^(?:building|bldg\.?|مبنى)\s*#?\s*(\d+)$/i);
      const pm2 = part.match(/^(?:plot|extra|unit|مخطط|رقم\s+إضافي)\s*#?\s*(\d+)$/i);
      if (bm) building = bm[1].padStart(4, "0");
      else if (pm2) plot = pm2[1].padStart(4, "0");
      else rest.push(part);
    }

    let city = "";
    let district = "";
    let street = "";
    if (rest.length === 1) {
      street = rest[0];
      city = rest[0];
    } else if (rest.length === 2) {
      street = rest[0];
      city = rest[1];
    } else if (rest.length >= 3) {
      city = rest[rest.length - 1];
      district = rest[rest.length - 2];
      street = rest.slice(0, rest.length - 2).join(", ");
    }

    return {
      street: street || "—",
      building,
      plot,
      district: district || city || "—",
      city: city || "Riyadh",
      postal,
      region: city || district || "Riyadh",
    };
  }

  function partyXmlLines(p, indent) {
    const lines = [];
    const add = (s) => lines.push(indent + s);

    if (p.cr) {
      add(`<cac:PartyIdentification>`);
      add(`  <cbc:ID schemeID="CRN">${xesc(p.cr)}</cbc:ID>`);
      add(`</cac:PartyIdentification>`);
    }

    if (!p.omitAddress) {
      const a = parseAddress(p.addrEn, p.addrAr);
      add(`<cac:PostalAddress>`);
      add(`  <cbc:StreetName>${xesc(a.street)}</cbc:StreetName>`);
      add(`  <cbc:BuildingNumber>${xesc(a.building)}</cbc:BuildingNumber>`);
      add(`  <cbc:PlotIdentification>${xesc(a.plot)}</cbc:PlotIdentification>`);
      add(`  <cbc:CitySubdivisionName>${xesc(a.district)}</cbc:CitySubdivisionName>`);
      add(`  <cbc:CityName>${xesc(a.city)}</cbc:CityName>`);
      add(`  <cbc:PostalZone>${xesc(a.postal)}</cbc:PostalZone>`);
      add(`  <cbc:CountrySubentity>${xesc(a.region)}</cbc:CountrySubentity>`);
      add(`  <cac:Country>`);
      add(`    <cbc:IdentificationCode>SA</cbc:IdentificationCode>`);
      add(`  </cac:Country>`);
      add(`</cac:PostalAddress>`);
    }

    if (p.vat) {
      add(`<cac:PartyTaxScheme>`);
      add(`  <cbc:CompanyID>${xesc(p.vat)}</cbc:CompanyID>`);
      add(`  <cac:TaxScheme>`);
      add(`    <cbc:ID>VAT</cbc:ID>`);
      add(`  </cac:TaxScheme>`);
      add(`</cac:PartyTaxScheme>`);
    }

    add(`<cac:PartyLegalEntity>`);
    add(`  <cbc:RegistrationName>${xesc(p.name)}</cbc:RegistrationName>`);
    add(`</cac:PartyLegalEntity>`);

    return lines;
  }

  function exportParties() {
    const s = state;
    const seller = s.seller;
    const buyer = s.buyer;
    const buyerHasAny = [buyer.nameAr, buyer.nameEn, buyer.addrAr, buyer.addrEn, buyer.vat, buyer.cr]
      .some((v) => v.trim());

    const sellerParty = {
      name: seller.nameAr.trim() || seller.nameEn.trim() || "Seller",
      cr: seller.cr.trim(),
      vat: seller.vat.trim(),
      addrEn: seller.addrEn,
      addrAr: seller.addrAr,
      omitAddress: false,
    };
    const buyerParty = {
      name: buyerHasAny ? (buyer.nameAr.trim() || buyer.nameEn.trim()) : "Cash Customer",
      cr: buyerHasAny ? buyer.cr.trim() : "",
      vat: buyerHasAny ? buyer.vat.trim() : "",
      addrEn: buyerHasAny ? buyer.addrEn : "",
      addrAr: buyerHasAny ? buyer.addrAr : "",
      // Postal address is optional on simplified invoices / cash sales — omit when not supplied
      omitAddress: !(buyerHasAny && (buyer.addrEn.trim() || buyer.addrAr.trim())),
    };
    return { sellerParty, buyerParty };
  }

  // Bank account → UBL PayeeFinancialAccount (inside cac:PaymentMeans)
  function bankXmlLines(indent) {
    const b = state.seller;
    const iban = b.iban.replace(/\s+/g, "").toUpperCase();
    const account = b.bankAccount.trim();
    const bankName = b.bankName.trim();
    const accName = b.bankAccName.trim();
    const swift = b.swift.replace(/\s+/g, "").toUpperCase();
    const id = iban || account;
    if (!id && !accName && !bankName && !swift) return [];

    const L = [];
    const add = (s) => L.push(indent + s);
    add(`<cac:PayeeFinancialAccount>`);
    if (id) add(`  <cbc:ID>${xesc(id)}</cbc:ID>`);
    if (accName) add(`  <cbc:Name>${xesc(accName)}</cbc:Name>`);
    // Keep the local account number alongside the IBAN when both are supplied
    if (iban && account && account !== iban) add(`  <cbc:AliasName>${xesc(account)}</cbc:AliasName>`);
    if (bankName || swift) {
      add(`  <cac:FinancialInstitutionBranch>`);
      if (bankName) add(`    <cbc:Name>${xesc(bankName)}</cbc:Name>`);
      add(`    <cac:FinancialInstitution>`);
      if (swift) add(`      <cbc:ID>${xesc(swift)}</cbc:ID>`);
      if (bankName) add(`      <cbc:Name>${xesc(bankName)}</cbc:Name>`);
      add(`    </cac:FinancialInstitution>`);
      add(`  </cac:FinancialInstitutionBranch>`);
    }
    add(`</cac:PayeeFinancialAccount>`);
    return L;
  }

  function buildInvoiceXml() {
    const s = state;
    const cfg = activeConfig();
    const kind = cfg.kind;
    const isNote = kind === "credit" || kind === "debit";
    const t = computeTotals(s.items);
    // ZATCA subtype: NNPNESB → 01 standard / 02 simplified, then third-party, nominal, export, summary, self-billed flags (all 0)
    const typeName = cfg.simplified ? "0200000" : "0100000";
    const typeCode = isNote ? cfg.code : "388"; // 388 tax invoice / 381 credit note / 383 debit note
    const note = s.notes.trim();
    const reason = s.reason.trim().slice(0, 127); // ZATCA KSA-10: max 127 chars
    const { sellerParty, buyerParty } = exportParties();
    const qrPayload = getZatcaPayload(t) || "";
    const issueDate = s.issueDate || isoDate(new Date());

    const L = [];
    L.push(`<?xml version="1.0" encoding="UTF-8"?>`);
    L.push(`<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"`);
    L.push(`  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"`);
    L.push(`  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">`);
    L.push(`  <cbc:ProfileID>reporting:1.0</cbc:ProfileID>`);
    L.push(`  <cbc:ID>${xesc(s.invoiceNumber.trim() || "INV-1")}</cbc:ID>`);
    L.push(`  <cbc:UUID>${makeUuid()}</cbc:UUID>`);
    L.push(`  <cbc:IssueDate>${xesc(issueDate)}</cbc:IssueDate>`);
    L.push(`  <cbc:IssueTime>${localTimeStr()}</cbc:IssueTime>`);
    L.push(`  <cbc:InvoiceTypeCode name="${typeName}">${typeCode}</cbc:InvoiceTypeCode>`);
    if (note) L.push(`  <cbc:Note>${xesc(note)}</cbc:Note>`);
    L.push(`  <cbc:DocumentCurrencyCode>SAR</cbc:DocumentCurrencyCode>`);
    L.push(`  <cbc:TaxCurrencyCode>SAR</cbc:TaxCurrencyCode>`);
    L.push(`  <cbc:LineCountNumeric>${t.lines.length}</cbc:LineCountNumeric>`);

    // PO No. / Doc. No. → Buyer's order reference (optional, UBL sequence: after LineCountNumeric, before BillingReference)
    const poNumber = s.poNumber.trim().slice(0, 127);
    if (poNumber) {
      L.push(`  <cac:OrderReference>`);
      L.push(`    <cbc:ID>${xesc(poNumber)}</cbc:ID>`);
      L.push(`  </cac:OrderReference>`);
    }

    // Credit / debit notes reference the original tax invoice (after LineCountNumeric, before AdditionalDocumentReference per UBL sequence)
    if (isNote && s.refInvoice.trim()) {
      L.push(`  <cac:BillingReference>`);
      L.push(`    <cac:InvoiceDocumentReference>`);
      L.push(`      <cbc:ID>${xesc(s.refInvoice.trim())}</cbc:ID>`);
      if (s.refDate) L.push(`      <cbc:IssueDate>${xesc(s.refDate)}</cbc:IssueDate>`);
      L.push(`    </cac:InvoiceDocumentReference>`);
      L.push(`  </cac:BillingReference>`);
    }

    if (qrPayload) {
      L.push(`  <cac:AdditionalDocumentReference>`);
      L.push(`    <cbc:ID>QR</cbc:ID>`);
      L.push(`    <cac:Attachment>`);
      L.push(`      <cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain" encodingCode="Base64">${qrPayload}</cbc:EmbeddedDocumentBinaryObject>`);
      L.push(`    </cac:Attachment>`);
      L.push(`  </cac:AdditionalDocumentReference>`);
    }

    L.push(`  <cac:AccountingSupplierParty>`);
    L.push(`    <cac:Party>`);
    L.push(...partyXmlLines(sellerParty, "      "));
    L.push(`    </cac:Party>`);
    L.push(`  </cac:AccountingSupplierParty>`);
    L.push(`  <cac:AccountingCustomerParty>`);
    L.push(`    <cac:Party>`);
    L.push(...partyXmlLines(buyerParty, "      "));
    L.push(`    </cac:Party>`);
    L.push(`  </cac:AccountingCustomerParty>`);

    L.push(`  <cac:Delivery>`);
    L.push(`    <cbc:ActualDeliveryDate>${xesc(issueDate)}</cbc:ActualDeliveryDate>`);
    L.push(`  </cac:Delivery>`);
    L.push(`  <cac:PaymentMeans>`);
    L.push(`    <cbc:PaymentMeansCode>42</cbc:PaymentMeansCode>`);
    // ZATCA BR-KSA-17 / KSA-10: credit & debit notes carry the reason for issuance here
    if (isNote && reason) L.push(`    <cbc:InstructionNote>${xesc(reason)}</cbc:InstructionNote>`);
    L.push(...bankXmlLines("    "));
    L.push(`  </cac:PaymentMeans>`);

    // Tax totals grouped by VAT category (S / Z / E)
    const vatRank = { S: 0, Z: 1, E: 2 };
    const groups = new Map();
    for (const ln of t.lines) {
      const g = groups.get(ln.vat) || { id: ln.vat, percent: Math.round(ln.rate * 100), taxable: 0, tax: 0 };
      g.taxable += ln.net;
      g.tax += ln.vatAmount;
      groups.set(ln.vat, g);
    }

    L.push(`  <cac:TaxTotal>`);
    L.push(`    <cbc:TaxAmount currencyID="SAR">${amt(t.vat)}</cbc:TaxAmount>`);
    const sortedGroups = [...groups.values()].sort((a, b) => (vatRank[a.id] ?? 0) - (vatRank[b.id] ?? 0));
    for (const g of sortedGroups) {
      L.push(`    <cac:TaxSubtotal>`);
      L.push(`      <cbc:TaxableAmount currencyID="SAR">${amt(g.taxable)}</cbc:TaxableAmount>`);
      L.push(`      <cbc:TaxAmount currencyID="SAR">${amt(g.tax)}</cbc:TaxAmount>`);
      L.push(`      <cac:TaxCategory>`);
      L.push(`        <cbc:ID schemeID="UN/ECE 5305">${g.id}</cbc:ID>`);
      L.push(`        <cbc:Percent>${g.percent}</cbc:Percent>`);
      if (g.id === "Z" || g.id === "E") {
        L.push(`        <cbc:TaxExemptionReasonCode>VATEX-SA-XX</cbc:TaxExemptionReasonCode>`);
        L.push(`        <cbc:TaxExemptionReason>${g.id === "Z" ? "Zero-rated supply" : "Exempt supply"}</cbc:TaxExemptionReason>`);
      }
      L.push(`        <cac:TaxScheme>`);
      L.push(`          <cbc:ID schemeID="UN/ECE 5153">VAT</cbc:ID>`);
      L.push(`        </cac:TaxScheme>`);
      L.push(`      </cac:TaxCategory>`);
      L.push(`    </cac:TaxSubtotal>`);
    }
    L.push(`  </cac:TaxTotal>`);
    L.push(`  <cac:TaxTotal>`);
    L.push(`    <cbc:TaxAmount currencyID="SAR">${amt(t.vat)}</cbc:TaxAmount>`);
    L.push(`  </cac:TaxTotal>`);

    L.push(`  <cac:LegalMonetaryTotal>`);
    L.push(`    <cbc:LineExtensionAmount currencyID="SAR">${amt(t.taxable)}</cbc:LineExtensionAmount>`);
    L.push(`    <cbc:TaxExclusiveAmount currencyID="SAR">${amt(t.taxable)}</cbc:TaxExclusiveAmount>`);
    L.push(`    <cbc:TaxInclusiveAmount currencyID="SAR">${amt(t.grand)}</cbc:TaxInclusiveAmount>`);
    L.push(`    <cbc:AllowanceTotalAmount currencyID="SAR">${amt(t.discount)}</cbc:AllowanceTotalAmount>`);
    L.push(`    <cbc:PrepaidAmount currencyID="SAR">0.00</cbc:PrepaidAmount>`);
    L.push(`    <cbc:PayableAmount currencyID="SAR">${amt(t.grand)}</cbc:PayableAmount>`);
    L.push(`  </cac:LegalMonetaryTotal>`);

    const sorted = [...t.lines].sort((a, b) => (vatRank[a.vat] ?? 0) - (vatRank[b.vat] ?? 0));
    sorted.forEach((ln, i) => {
      L.push(`  <cac:InvoiceLine>`);
      L.push(`    <cbc:ID>${i + 1}</cbc:ID>`);
      L.push(`    <cbc:InvoicedQuantity unitCode="PCE">${plainQty(ln.qty)}</cbc:InvoicedQuantity>`);
      L.push(`    <cbc:LineExtensionAmount currencyID="SAR">${amt(ln.net)}</cbc:LineExtensionAmount>`);
      L.push(`    <cac:TaxTotal>`);
      L.push(`      <cbc:TaxAmount currencyID="SAR">${amt(ln.vatAmount)}</cbc:TaxAmount>`);
      L.push(`      <cbc:RoundingAmount currencyID="SAR">${amt(ln.total)}</cbc:RoundingAmount>`);
      L.push(`    </cac:TaxTotal>`);
      L.push(`    <cac:Item>`);
      L.push(`      <cbc:Name>${xesc(ln.desc || "Item " + (i + 1))}</cbc:Name>`);
      L.push(`      <cac:ClassifiedTaxCategory>`);
      L.push(`        <cbc:ID>${ln.vat}</cbc:ID>`);
      L.push(`        <cbc:Percent>${Math.round(ln.rate * 100)}</cbc:Percent>`);
      if (ln.vat === "Z" || ln.vat === "E") {
        L.push(`        <cbc:TaxExemptionReasonCode>VATEX-SA-XX</cbc:TaxExemptionReasonCode>`);
        L.push(`        <cbc:TaxExemptionReason>${ln.vat === "Z" ? "Zero-rated supply" : "Exempt supply"}</cbc:TaxExemptionReason>`);
      }
      L.push(`        <cac:TaxScheme>`);
      L.push(`          <cbc:ID>VAT</cbc:ID>`);
      L.push(`        </cac:TaxScheme>`);
      L.push(`      </cac:ClassifiedTaxCategory>`);
      L.push(`    </cac:Item>`);
      L.push(`    <cac:Price>`);
      L.push(`      <cbc:PriceAmount currencyID="SAR">${amt(ln.price)}</cbc:PriceAmount>`);
      if (ln.discount > 0) {
        L.push(`      <cac:AllowanceCharge>`);
        L.push(`        <cbc:ChargeIndicator>false</cbc:ChargeIndicator>`);
        L.push(`        <cbc:AllowanceChargeReason>discount</cbc:AllowanceChargeReason>`);
        L.push(`        <cbc:Amount currencyID="SAR">${amt(ln.discount)}</cbc:Amount>`);
        L.push(`      </cac:AllowanceCharge>`);
      }
      L.push(`    </cac:Price>`);
      L.push(`  </cac:InvoiceLine>`);
    });

    L.push(`</Invoice>`);
    return L.join("\n") + "\n";
  }

  function buildDespatchXml() {
    const s = state;
    const note = s.notes.trim();
    const { sellerParty, buyerParty } = exportParties();
    const issueDate = s.issueDate || isoDate(new Date());

    const L = [];
    L.push(`<?xml version="1.0" encoding="UTF-8"?>`);
    L.push(`<DespatchAdvice xmlns="urn:oasis:names:specification:ubl:schema:xsd:DespatchAdvice-2"`);
    L.push(`  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"`);
    L.push(`  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">`);
    L.push(`  <cbc:ID>${xesc(s.invoiceNumber.trim() || "DN-1")}</cbc:ID>`);
    L.push(`  <cbc:UUID>${makeUuid()}</cbc:UUID>`);
    L.push(`  <cbc:IssueDate>${xesc(issueDate)}</cbc:IssueDate>`);
    L.push(`  <cbc:IssueTime>${localTimeStr()}</cbc:IssueTime>`);
    L.push(`  <cbc:DespatchAdviceTypeCode>00</cbc:DespatchAdviceTypeCode>`);
    if (note) L.push(`  <cbc:Note>${xesc(note)}</cbc:Note>`);
    if (s.poNumber.trim()) {
      L.push(`  <cac:OrderReference>`);
      L.push(`    <cbc:ID>${xesc(s.poNumber.trim().slice(0, 127))}</cbc:ID>`);
      L.push(`  </cac:OrderReference>`);
    }

    L.push(`  <cac:DespatchSupplierParty>`);
    L.push(`    <cac:Party>`);
    L.push(...partyXmlLines(sellerParty, "      "));
    L.push(`    </cac:Party>`);
    L.push(`  </cac:DespatchSupplierParty>`);
    L.push(`  <cac:DeliveryCustomerParty>`);
    L.push(`    <cac:Party>`);
    L.push(...partyXmlLines(buyerParty, "      "));
    L.push(`    </cac:Party>`);
    L.push(`  </cac:DeliveryCustomerParty>`);

    L.push(`  <cac:Shipment>`);
    L.push(`    <cbc:ID>1</cbc:ID>`);
    L.push(`    <cac:Delivery>`);
    L.push(`      <cbc:ActualDeliveryDate>${xesc(issueDate)}</cbc:ActualDeliveryDate>`);
    L.push(`    </cac:Delivery>`);
    L.push(`  </cac:Shipment>`);

    s.items.forEach((it, i) => {
      L.push(`  <cac:DespatchLine>`);
      L.push(`    <cbc:ID>${i + 1}</cbc:ID>`);
      L.push(`    <cbc:DeliveredQuantity unitCode="PCE">${plainQty(it.qty)}</cbc:DeliveredQuantity>`);
      L.push(`    <cac:OrderLineReference>`);
      L.push(`      <cbc:LineID>${i + 1}</cbc:LineID>`);
      L.push(`    </cac:OrderLineReference>`);
      L.push(`    <cac:Item>`);
      L.push(`      <cbc:Name>${xesc(String(it.desc || "").trim() || "Item " + (i + 1))}</cbc:Name>`);
      L.push(`    </cac:Item>`);
      L.push(`  </cac:DespatchLine>`);
    });

    L.push(`</DespatchAdvice>`);
    return L.join("\n") + "\n";
  }

  function buildXmlExport() {
    const cfg = activeConfig();
    const kind = cfg.kind;
    if (kind === "quotation" || kind === "proforma") return null;
    const safeName = (state.invoiceNumber.trim() || "document").replace(/[^A-Za-z0-9._-]+/g, "-");

    if (kind === "delivery") {
      return {
        xml: buildDespatchXml(),
        fileName: `${safeName}.xml`,
        title: "UBL 2.1 DespatchAdvice",
        sub: "Delivery note XML — not a tax document",
        note: "UBL 2.1 DespatchAdvice reflecting the delivery note. Address parts and building/plot numbers are derived from the single-line address — review them before sending to your ERP or customer.",
      };
    }

    const isNote = kind === "credit" || kind === "debit";
    const hasExempt = computeTotals(state.items).lines.some((ln) => ln.vat === "Z" || ln.vat === "E");
    const checks = ["review the address fields (derived from the one-line address)"];
    if (hasExempt) checks.push("replace VATEX-SA-XX with the correct exemption reason code on zero-rated/exempt lines");
    if (!state.seller.vat.trim()) checks.push("add the seller VAT number (also needed for the QR code)");
    if (!cfg.simplified && !state.buyer.vat.trim()) checks.push("add the buyer VAT number, required on standard tax invoices");
    if (isNote && !state.refInvoice.trim()) checks.push("add the reference invoice number (cac:BillingReference)");
    if (isNote && !state.reason.trim()) checks.push("add the reason for issuance — required in PaymentMeans/InstructionNote");
    if (state.seller.iban.trim() && !ibanValid(state.seller.iban)) checks.push("fix the IBAN — it does not pass the Saudi IBAN (mod-97) check");
    checks.push("generate the invoice hash and cryptographic stamp with the ZATCA SDK");

    const typeName = cfg.simplified ? "0200000" : "0100000";
    const typeCode = isNote ? cfg.code : "388";
    const kindLabel = isNote
      ? (kind === "credit" ? "Credit note" : "Debit note")
      : (cfg.simplified ? "Simplified tax invoice" : "Standard tax invoice");
    const noteName = kind === "credit" ? "Credit Note" : "Debit Note";
    const rootNote = isNote
      ? ` ZATCA credit and debit notes use the UBL <Invoice> root element with code ${cfg.code}, the original invoice in BillingReference and the reason for issuance in InstructionNote.`
      : "";

    return {
      xml: buildInvoiceXml(),
      fileName: isNote ? `${kind}-note-${safeName}.xml` : `invoice-${safeName}.xml`,
      title: isNote ? `UBL 2.1 Invoice (${noteName}) — ZATCA style` : "UBL 2.1 Invoice (ZATCA style)",
      sub: `${kindLabel} — type code ${typeCode} · InvoiceTypeCode name="${typeName}" · ProfileID reporting:1.0 · Currency SAR`,
      note: `Before submitting through Fatoora (Phase 2): ${checks.join("; ")}.${rootNote}`,
    };
  }

  // ---------- XML modal ----------

  let currentXml = null;

  function openXmlModal() {
    const data = buildXmlExport();
    if (!data) return;
    currentXml = data;
    $("xml-modal-title").textContent = data.title;
    $("xml-modal-sub").textContent = data.sub;
    $("xml-note").textContent = data.note;
    $("xml-code").textContent = data.xml;
    $("xml-copy").textContent = "Copy XML";
    $("xml-modal").hidden = false;
    $("xml-close").focus();
  }

  function closeXmlModal() {
    $("xml-modal").hidden = true;
    currentXml = null;
    $("xml-btn").focus();
  }

  $("xml-btn").addEventListener("click", openXmlModal);
  $("xml-close").addEventListener("click", closeXmlModal);

  $("xml-modal").addEventListener("click", (e) => {
    if (e.target === $("xml-modal")) closeXmlModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("xml-modal").hidden) closeXmlModal();
  });

  $("xml-copy").addEventListener("click", async () => {
    if (!currentXml) return;
    const btn = $("xml-copy");
    let ok = false;
    try {
      await navigator.clipboard.writeText(currentXml.xml);
      ok = true;
    } catch (_) {
      /* clipboard API unavailable — fall back to selecting the text */
    }
    if (!ok) {
      try {
        const range = document.createRange();
        range.selectNodeContents($("xml-code"));
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        ok = document.execCommand("copy");
      } catch (_) {
        ok = false;
      }
    }
    btn.textContent = ok ? "Copied ✓" : "Selected — press Ctrl+C";
    if (!ok) $("xml-code").focus();
    setTimeout(() => { btn.textContent = "Copy XML"; }, 2000);
  });

  $("xml-download").addEventListener("click", () => {
    if (!currentXml) return;
    try {
      const blob = new Blob([currentXml.xml], { type: "application/xml" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = currentXml.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (_) {
      /* downloads may be blocked in sandboxed previews — use Copy instead */
    }
  });

  // ---------- Toolbar ----------

  $("print-btn").addEventListener("click", () => window.print());

  $("reset-btn").addEventListener("click", () => {
    clearTimeout(saveTimer);
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch (_) { /* ignore */ }
    location.reload();
  });

  window.addEventListener("resize", () => {
    fitPaper();
  });

  // ---------- Init ----------

  syncStaticFields();
  updateDynamicUi();
  renderItemsEditor();
  syncLogoUi();
  validateVats();
  renderPreview();

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(fitPaper);
  }
})();
