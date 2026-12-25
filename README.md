# Saudi Tax Invoice Builder

A single-page Saudi tax invoice builder in ZATCA format — Arabic / English, A4 print-ready.

## Features

- Document types: tax invoice (standard / simplified), credit note, debit note, quotation, proforma invoice, delivery note
- Bilingual Arabic / English layout with four colour formats
- Automatic VAT calculation (15%, zero-rated, exempt), discounts and amount in words
- ZATCA Phase 1 TLV QR code (seller, VAT number, timestamp, total, VAT)
- UBL 2.1 XML export (`Invoice`, `CreditNote` / debit as `Invoice` type 383, `DespatchAdvice`)
- Bank account details (`PayeeFinancialAccount`) and IBAN validation
- Drafts auto-saved in the browser (`localStorage`)

## Run locally

Open `index.html` in any modern browser. No build step, no dependencies, and no server required — all assets are local.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page layout, editor form and XML preview modal |
| `invoice.css` | App layout, print styles and colour themes |
| `invoice.js` | State, VAT calculations, preview rendering, QR and UBL XML export |
| `qrcode.js` | QR code generator library |

## Print / PDF

In the browser print dialog choose **A4**, margins **None**, and enable **Background graphics**.
