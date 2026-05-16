# Cagliari Calcio — Digital Strategy Dashboard v2

Full digital revenue dashboard + sponsor CRM. Built with Node.js + Express + SQLite.

## Stack
- **Frontend:** Single-page HTML/CSS/JS (1.1MB, all assets embedded)
- **Backend:** Node.js 20 + Express 4
- **Database:** SQLite via better-sqlite3 (file: `db/cagliari.db`)
- **Languages:** English / Italian toggle

## Quick Start on Replit

1. Upload this zip to Replit (New Repl → Upload)
2. Shell: `npm install`
3. Click **Run**
4. Dashboard is live at your Replit URL

## Project Structure

```
cagliari-v2/
├── server.js          ← Express app entry point
├── package.json
├── .replit            ← Replit config
├── .env.example       ← Copy to .env
├── db/
│   └── database.js    ← SQLite schema + 10 seed brands
├── routes/
│   ├── brands.js      ← GET/POST/PATCH/DELETE /api/brands
│   ├── deals.js       ← GET/POST/PATCH /api/deals + nested deliverables
│   ├── deliverables.js← PATCH /api/deliverables/:id
│   ├── payments.js    ← GET/POST /api/payments, PATCH mark-paid
│   └── obligations.js ← GET/PATCH /api/obligations
└── public/
    ├── index.html     ← Full dashboard (all assets embedded)
    └── assets/
        └── CAG-01.png ← Club crest
```

## API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /api/health | Server health check |
| GET | /api/summary | CRM KPI totals |
| GET | /api/brands | All brands in pipeline |
| POST | /api/brands | Add brand |
| PATCH | /api/brands/:id | Update brand status etc. |
| DELETE | /api/brands/:id | Remove brand |
| GET | /api/deals | All deals with brand name |
| GET | /api/deals/:id | Deal + deliverables + payments |
| POST | /api/deals | Create deal |
| PATCH | /api/deals/:id | Update deal |
| GET | /api/deals/:id/deliverables | List deliverables |
| POST | /api/deals/:id/deliverables | Add deliverable |
| PATCH | /api/deliverables/:id | Update deliverable (mark live, add post URL) |
| GET | /api/payments | All invoices |
| POST | /api/payments | Create invoice |
| PATCH | /api/payments/:id/mark-paid | Mark paid + auto-compute splits |
| GET | /api/obligations | Revenue share obligations |
| PATCH | /api/obligations/:id | Mark obligation paid |

## Next Features to Build

- [ ] Password protection middleware
- [ ] Deal detail modal in frontend
- [ ] PDF contract upload (Replit Object Storage)
- [ ] Invoice PDF generation
- [ ] Email alerts for overdue payments
- [ ] Player portal (read-only view per entity)
- [ ] DAIS webhook receiver
- [ ] Live match data feed integration
- [ ] Fan Token utility engine (WF-13)
