<div align="center">

# AXCRM

**One inquiry, followed all the way to revenue.**

A sales CRM for goorm's AX team, running on nothing but Google Sheets and Apps Script.

![Google Apps Script](https://img.shields.io/badge/Google_Apps_Script-4285F4?logo=googleappsscript&logoColor=white)
![Google Sheets](https://img.shields.io/badge/Google_Sheets-as_database-34A853?logo=googlesheets&logoColor=white)
![No server](https://img.shields.io/badge/server-none-1f2937)

[한국어 README](README.ko.md)

<img src="assets/inquiry_to_revenue.gif" width="900" alt="An inquiry gets an owner, becomes a customer and a deal, moves along the board, is signed as a contract, and the dashboard numbers go up">

<sub>The app's own screens and code, run locally. All companies, people and amounts are made-up sample data.</sub>

</div>

---

## In Short

Inquiries used to sit in a mailbox and a form. Nobody could say which ones were waiting, or how much money they turned into.

AXCRM gives every inquiry an owner and a next step, and keeps it linked to everything that follows: customer, deal, quote, contract and revenue.

| Before | With AXCRM |
|---|---|
| Inquiries get lost between the mailbox and the web form | They land in one list, and the ones with no owner are marked in red |
| Follow-ups and quotes go out late | Each deal carries a next action. Late ones come first in **Today** and in a morning email |
| Nobody knows what an inquiry was worth | Inquiry → deal → contract → revenue are linked, so conversion and revenue add up by themselves |

## What It Looks Like

### See where deals get stuck

The board shows every open deal by stage. The panel on top counts deals that are late or have no next action, and points to the stage that needs help first.

<img src="assets/pipeline.png" width="900" alt="Pipeline board with a health panel that marks the proposal stage as the bottleneck">

### Know what to do today

Late, due today, no next action, coming up, and contracts about to end, all in one list. Finishing a task records the activity and asks for the next one.

<img src="assets/today.png" width="900" alt="Today page listing overdue tasks and deals with no next action">

### Watch the numbers

New inquiries, open deals, wins, revenue against the yearly target, and a forecast weighted by stage.

<img src="assets/dashboard.png" width="900" alt="Dashboard with monthly revenue, won deals, revenue by product and open pipeline">

There are also pages for customers (contacts, deals and revenue in one place), quotes, contracts, and revenue analysis with CSV and PDF export. One search box covers them all.

## How It Works

```mermaid
flowchart LR
    A["Company<br/>inquiry sheet"] --> B["Inquiry"] --> C["Customer<br/>+ deal"] --> D["Quote"] --> E["Contract"] --> F["Revenue"]
```

Inquiries from the mailbox and the landing page are first collected in one company sheet, and the CRM picks them up from there.

Customers and deals are kept apart, so one customer can come back many times without being entered again.

```mermaid
erDiagram
    ACCOUNTS ||--o{ CONTACTS : has
    ACCOUNTS ||--o{ OPPORTUNITIES : has
    LEADS |o--o| OPPORTUNITIES : "becomes"
    OPPORTUNITIES ||--o{ QUOTES : has
    OPPORTUNITIES ||--o{ TASKS : has
    OPPORTUNITIES ||--o{ ACTIVITIES : has
    OPPORTUNITIES ||--o| CONTRACTS : "is signed as"
    CONTRACTS ||--o{ SALES : creates
```

Each box is one sheet. Three more sheets hold the staff (`USERS`), price list (`PRODUCTS`) and drop-down values (`CODE_MASTER`).

### Things nobody has to type

| When | What happens |
|---|---|
| Every 10 minutes | New rows in the company inquiry sheet become inquiries. Known ones are updated, not added twice |
| An inquiry is converted | The CRM looks for the same company first, then adds a customer and a deal, or only a deal |
| A deal changes stage | The change is written to its history, and the inquiry follows |
| A contract is saved | The deal is won, revenue is recorded, and the company becomes an existing customer |
| Every morning around 8:30 | Each salesperson gets an email with late and due follow-ups |
| Every night | Contracts switch to *running* or *ended* by their dates |
| Every month | Customers with no contact for 6 months and no open deal become *dormant* |

Totals such as a customer's revenue are never stored. They are worked out from the contracts each time, so they can't drift.

<details>
<summary><b>Stages and win chance used for the forecast</b></summary>

| Stage | Chance |
|---|---|
| New inquiry | 10% |
| First contact | 15% |
| Consultation | 20% |
| Proposal / options | 35% |
| Quote | 50% |
| Negotiation | 80% |
| Contract signed, running, ended | 100% |

</details>

## Set It Up

You need a Google Workspace account. There is no server to run.

1. Make an empty Google Sheet, then open **Extensions → Apps Script**.
2. Put the files from [`files/`](files) in the project. With [clasp](https://github.com/google/clasp), set your own script ID in `.clasp.json` and run `clasp push`.
3. In `Setup.js`, run **`initCrm`** once and allow access. It makes the sheets, drop-down values and price list.
4. Reload the sheet. In the new **영업 CRM** menu, choose **② 샘플 데이터 생성** to fill it with sample data. Before real use, **샘플 데이터 삭제** clears it. It empties the customer, deal, contract and history sheets completely, so never run it once real records are in.
5. Choose **트리거 설치** in the same menu to turn on the automatic jobs.
6. **Deploy → New deployment → Web app**. The address you get is the CRM.

The app runs as the person who opens it, so each user needs edit access to the sheet.

<details>
<summary><b>Optional settings (Script Properties)</b></summary>

| Key | What it turns on |
|---|---|
| `INBOUND_SPREADSHEET_ID`, `INBOUND_SHEET_NAME` | Reads inquiries from another spreadsheet. Without them, the `INBOUND_RAW` tab is used |
| `QUOTE_TEMPLATE_ID`, `CRM_ROOT_FOLDER_ID` | Makes quote PDFs from a Google Docs template and saves them in Drive |
| `WEBHOOK_TOKEN` | Password for sending inquiries straight to the app with `doPost`. Set it before you use that route |
| `LEAD_GMAIL_LABEL` | Label for the older Gmail import, which is now only a backup |

</details>

## Files

```text
files/
├── index.html              # all pages and styles
├── WorkflowUI.html         # the Today page
├── Code.js                 # entry point, timed jobs, webhook
├── Config.js               # sheet columns, drop-down values, win chances
├── Setup.js                # first setup, sample data, sheet menu
├── Utils.js                # reading and writing sheets, IDs, checks, cache
├── LeadService.js          # inquiries, inbound sync, conversion
├── AccountService.js       # customers, contacts, search, dormant customers
├── OpportunityService.js   # deals and stages
├── QuoteService.js         # quotes and quote PDFs
├── ContractService.js      # contracts, operation, revenue
├── ActivityService.js      # history, tasks, morning email
├── DashboardService.js     # dashboard and conversion
└── ExportService.js        # CSV and PDF export
```

`영업CRM_DB_v2.xlsx` is a ready-made database with sample data, if you would rather start from a filled sheet.

## Good to Know

- **Speed.** The first load takes about 2 to 4 seconds. With many thousands of rows, a real database would be the better choice.
- **Two people, one row.** If two people edit the same record at once, the later save wins.
- **Revenue date.** The full contract amount counts on the signing date. It is not spread over the contract period.
- **Not built yet.** Google Calendar, automatic links to contract files in Drive, and Google Chat alerts.

## Who Made It

[seoseohee](https://github.com/seoseohee) built the first working version: the data model, inquiry-to-revenue flow, dashboard and automatic jobs. [ghdtjdud](https://github.com/ghdtjdud) then added the inquiry sheet sync, the Today page, the pre-contract panel and the quote tool link, and restyled the dashboard.
