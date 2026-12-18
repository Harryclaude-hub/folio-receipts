# Folio

A receipt tracker that runs entirely in the browser. Photograph invoices, sort them into projects and folders, and Folio adds up net, VAT and gross per tax rate at every level.

No backend, no accounts, no dependencies. Data stays on the device (IndexedDB) and the app works offline as a PWA.

## Highlights

- Nested projects and folders with drag and drop, undo, and per-level totals
- Several VAT rates per receipt, rounded once per rate like a till receipt
- Recurring receipts, duplicate series, dashboard with 12-month chart
- Export to PDF (own writer, no library), CSV and ZIP
- Encrypted transfer between devices: PBKDF2-SHA-256 into AES-256-GCM, chunked and authenticated
- 43 tests for the calculation core, crypto, ZIP, PDF and CSV

## Run it

```
npm test
npm run server   # http://127.0.0.1:8123
```

No sign-up or login. On first open the app fills itself with invented sample receipts so you can click around right away. Everything stays in your browser; clearing site data resets it.

## Layout

`js/rechnen.js` calculation core, `js/auswertung.js` dashboard numbers, `js/krypto.js` encryption, `js/speicher.js` IndexedDB, `js/export.js` PDF, CSV and ZIP export, `js/app.js` views.

The interface is in German.

## About

Built by Karam.
