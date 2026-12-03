# Google Sheets Dual Sync Setup (MongoDB ↔ Google Sheets)

This app supports **two-way sync** between MongoDB (`AtmRecord`) and Google Sheets:

1. **Website → Google Sheets (instant)**: Adding an ATM entry (`Add Record`) or marking one as collected (`Mark Collected by Customer`) immediately pushes the row to your Google Sheet.
2. **Google Sheets → MongoDB (automatic + on-demand)**:
   - **Localhost or deployed**: Click **Sync Google Sheet** in ATM Search, or let the backend auto-sync every 30 seconds (`SHEET_SYNC_INTERVAL_MS=30000`). New rows added in the sheet are inserted into MongoDB and automatically receive their `Record ID` in column A.
   - **Deployed / public backend**: Configure `BACKEND_URL` and an installable `On edit` trigger in Apps Script for instant push on every cell edit.

## Step 1: Add the Apps Script to Your Google Sheet
1. Open your Google Sheet (or create a new one).
2. Click **Extensions → Apps Script**.
3. Replace the contents of `Code.gs` with [Code.gs](google-apps-script/Code.gs).
4. Optional:
   - Set `SHEET_SYNC_SECRET` to any random secret string (must match `server/.env`).
   - If your Express backend is hosted at a public URL (e.g. Render, Railway, or a tunnel), set `BACKEND_URL` (leave blank if running locally only).
5. Save, select `setupAtmSheet` in the top toolbar, and click **Run** (approve permissions when prompted). This creates the **ATM Records** tab with formatted columns.

## Step 2: Deploy as a Web App
1. In Apps Script, click **Deploy → New deployment**.
2. Select type **Web app**:
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
3. Click **Deploy** and copy the **Web app URL** (`https://script.google.com/macros/s/.../exec`).

## Step 3: Add an Installable On-Edit Trigger
1. In Apps Script, click the **Triggers** (clock icon) in the left sidebar.
2. Click **Add Trigger**:
   - Function: `handleSheetEdit`
   - Event source: `From spreadsheet`
   - Event type: `On edit`
3. Save. (This stamps `Updated At` on sheet edits and pushes completed rows when `BACKEND_URL` is set.)

## Step 4: Configure `server/.env`
Add these lines to `server/.env` (see `server/.env.example`):

```env
GOOGLE_SHEET_WEBHOOK_URL=https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec
SHEET_SYNC_SECRET=
SHEET_SYNC_INTERVAL_MS=30000
```

Restart the backend server (`npm --prefix server start`), then open **Search → ATM Search** and click **Sync Google Sheet** once to sync any existing MongoDB records and sheet rows.
