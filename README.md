# Odoo Fulfillment API — Evaluation Prototype

This is a proof-of-concept project exploring whether **Odoo Community Edition**
can serve as an open-source fulfillment/logistics backend for shipping hardware
to customers (smartphones, modems, TV boxes) — including replacement units and
return shipments.

## What problem does this solve?

In our OSS/BSS landscape, we want a clean separation between "place an order"
and "manage the physical fulfillment of that order." This prototype establishes
that boundary using two independent components:

1. **A Node.js/Express API** — the stable, narrow interface that OSS/BSS systems
   talk to. It knows nothing about Odoo's internal data model.
2. **A custom Odoo module** (`fulfillment_api`) — a thin REST controller inside
   Odoo that translates between this external API and Odoo's internal objects
   (`sale.order`, `stock.picking`).

```
OSS/BSS  --->  Express API (Node.js, port 3000)  --->  Odoo Controller (port 8069)  --->  Odoo ORM
```

The OSS/BSS side never sees Odoo's internal order states, model names, or IDs —
only a small, stable set of external statuses (`CREATED`, `PROCESSING`, `SHIPPED`,
`DELIVERED`, `CANCELLED`, `EXCEPTION`). If Odoo's internal workflow changes later,
only the translation layer needs to change, not the OSS/BSS integration.

## Repository contents

```
odoo-fulfillment-api/      Node.js/Express API (this is what OSS/BSS calls)
fulfillment_api/           Odoo custom module (Python controller + view extensions)
```

## Prerequisites

- Docker Desktop
- Node.js 18+ and npm
- An Odoo 17 Community instance running via Docker (instructions below build one
  from scratch if you don't have one yet)

## Step 1 — Start Odoo via Docker

If you don't already have an Odoo instance, create a `compose.yml`:

```yaml
name: odoo-sandbox
services:
  db:
    image: postgres:15
    environment:
      POSTGRES_DB: postgres
      POSTGRES_USER: odoo
      POSTGRES_PASSWORD: odoo
    volumes:
      - db-data:/var/lib/postgresql/data

  odoo:
    image: odoo:17.0
    depends_on:
      - db
    ports:
      - "8069:8069"
    environment:
      HOST: db
      USER: odoo
      PASSWORD: odoo
    volumes:
      - odoo-web-data:/var/lib/odoo
      - ./addons:/mnt/extra-addons

volumes:
  db-data:
  odoo-web-data:
```

```bash
docker compose up -d
```

Open `http://localhost:8069`, create a database, and log in.

## Step 2 — Install the custom Odoo module

1. Copy the `fulfillment_api/` folder from this repo into the `addons/` folder
   next to your `compose.yml`.
2. Restart Odoo so the new addon path is picked up:
   ```bash
   docker compose down
   docker compose up -d
   ```
3. In Odoo, enable Developer Mode (**Settings → General Settings**, scroll to
   the bottom → "Activate the developer mode").
4. Go to **Apps**, click **Update Apps List** (top menu), then search for
   "Fulfillment" and click **Activate** on the "Fulfillment API" module.

## Step 3 — Configure the shared secret (Odoo side)

Go to **Settings → Technical → Parameters → System Parameters → New**:

| Key | Value |
|---|---|
| `fulfillment_api.incoming_key` | choose any secret string, e.g. `odoo-test-secret-123` |

This is the secret the Express layer uses to authenticate against Odoo. It is
independent from the secret OSS/BSS uses to authenticate against Express (see
below) — two separate trust boundaries.

## Step 4 — Create test products

The controller looks up products by their **internal reference** (`default_code`
in Odoo). Go to **Inventory → Products → New** and create at least one product,
e.g.:

- Name: "Samsung Galaxy S24"
- Internal Reference: `SAMSUNG-S24`

Use whatever SKUs you plan to test with in your API calls.

## Step 5 — Run the Express API

```bash
cd odoo-fulfillment-api
npm install
cp .env.example .env
```

Edit `.env`:

```dotenv
ODOO_BASE_URL=http://localhost:8069
ODOO_API_KEY=odoo-test-secret-123
API_INCOMING_KEY=test-secret-123
```

- `ODOO_API_KEY` must match the system parameter value from Step 3.
- `API_INCOMING_KEY` is the secret that external callers (your test client, or
  the real OSS/BSS later) must send to Express.

```bash
npm start
```

You should see:
```
Odoo-Fulfillment-API läuft auf Port 3000 (development)
Odoo-Backend: http://localhost:8069
```

Verify it's alive:
```bash
curl http://localhost:3000/health
```

## Step 6 — Test the full flow

### Create a new shipment order

```bash
curl -X POST http://localhost:3000/api/orders \
  -H "Content-Type: application/json" \
  -H "X-Api-Key: test-secret-123" \
  -d '{
    "externalRef": "BSS-2026-00451",
    "orderType": "NEW_SHIPMENT",
    "customer": {
      "customerId": "KD-100234",
      "address": {
        "name": "Max Muster",
        "street": "Musterstrasse 1",
        "zip": "3000",
        "city": "Bern",
        "countryCode": "CH"
      },
      "phone": "+41791234567"
    },
    "items": [
      { "sku": "SAMSUNG-S24", "quantity": 1 }
    ]
  }'
```

Expected response (HTTP 201):
```json
{
  "externalRef": "BSS-2026-00451",
  "status": "PROCESSING",
  "createdAt": "2026-06-30T09:20:29.646598"
}
```

**On Windows/PowerShell**, multi-line `curl` with backslashes does not work
reliably. Save the JSON body to a file instead:

```powershell
@'
{ "externalRef": "BSS-2026-00451", "orderType": "NEW_SHIPMENT", ... }
'@ | Out-File -Encoding utf8 order.json

curl.exe -X POST http://localhost:3000/api/orders -H "Content-Type: application/json" -H "X-Api-Key: test-secret-123" -d "@order.json"
```

### Check order status

```bash
curl http://localhost:3000/api/orders/BSS-2026-00451 -H "X-Api-Key: test-secret-123"
```

### Create a replacement order (device swap, e.g. defective modem)

```bash
curl -X POST http://localhost:3000/api/orders \
  -H "Content-Type: application/json" \
  -H "X-Api-Key: test-secret-123" \
  -d '{
    "externalRef": "BSS-2026-00452",
    "orderType": "REPLACEMENT",
    "customer": { "customerId": "KD-100234", "address": { "name": "Max Muster", "street": "Musterstrasse 1", "zip": "3000", "city": "Bern", "countryCode": "CH" } },
    "items": [{ "sku": "MODEM-FRITZBOX-7530", "quantity": 1 }],
    "returnItem": {
      "sku": "MODEM-FRITZBOX-7530",
      "serialNumber": "SN-998877",
      "reason": "defekt"
    }
  }'
```

### Cancel an order

```bash
curl -X POST http://localhost:3000/api/orders/BSS-2026-00451/cancel \
  -H "Content-Type: application/json" \
  -H "X-Api-Key: test-secret-123" \
  -d '{"reason": "Customer cancelled"}'
```

### List orders (e.g. for polling)

```bash
curl "http://localhost:3000/api/orders?status=PROCESSING" -H "X-Api-Key: test-secret-123"
```

### Verify in the Odoo UI

Go to **Sales → Orders**. The order shows up with the "External Reference
(OSS/BSS)" and "Fulfillment Type" fields visible directly in the form (added by
this module's view extension), so support staff can match an Odoo order back to
the originating OSS/BSS ticket without needing developer mode.

## API reference (Express layer)

All `/api/orders/*` endpoints require the header `X-Api-Key: <API_INCOMING_KEY>`.

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/orders` | Create a new fulfillment order (new shipment, replacement, or return) |
| GET | `/api/orders/:externalRef` | Get the status of an order |
| POST | `/api/orders/:externalRef/cancel` | Cancel an order (if Odoo still allows it) |
| GET | `/api/orders?since=&status=` | List orders, e.g. for polling |
| GET | `/health` | Liveness check, no API key required |
| GET | `/health/ready` | Readiness check including Odoo reachability |

### External status values

`CREATED` → `PROCESSING` → `SHIPPED` → `DELIVERED`, or `CANCELLED` /
`EXCEPTION` (needs manual review, e.g. backorder).

For `REPLACEMENT`/`RETURN` orders, the response also includes `returnStatus`
with the same values, since the outbound (new device) and inbound (returned
device) flows can progress independently.

## Known simplifications (intentional, for evaluation purposes)

- **Authentication** is a simple shared-secret header (`X-Api-Key`). Fine for a
  prototype; a production rollout should consider OAuth2 client credentials or
  at least key rotation.
- **`inTransit` detection** is a heuristic (picking state `assigned` + a
  tracking number present), since Odoo Community has no native "in transit"
  status. A real carrier integration (Swiss Post, DPD, etc.) would replace this
  with actual tracking events.
- **Return handling** creates a plain incoming `stock.picking` without linking
  to a formal RMA/complaint number. If we later adopt a dedicated RMA process,
  this should hook into that instead of creating pickings directly.
- **Product lookup** is by Odoo's internal reference (`default_code`), so SKUs
  used by OSS/BSS must exactly match what's configured in Odoo's product
  catalog.

## Open questions for evaluation

- Does Odoo Community's stock/picking model cover our actual warehouse
  processes (multiple warehouses, serial number tracking for returned
  hardware), or would we need Odoo Enterprise / a different WMS?
  - Does Odoo Enterprise / a different WMS work better for this case?
- Do we need a formal RMA workflow, and if so, should it live in Odoo or
  upstream in OSS/BSS?
- What's the right carrier integration (Swiss Post, DPD) for real tracking
  data, and does that change the `inTransit` logic?
- Authentication: is shared-secret sufficient for an internal system-to-system
  call, or should we require OAuth2/mTLS given Quickline's data classification
  rules?