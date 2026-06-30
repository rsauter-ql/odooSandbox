# Fulfillment API (Odoo Custom-Modul)

Schlanker REST-Controller in Odoo, der von der Node.js/Express-Fassade
(siehe `odoo-fulfillment-api`-Projekt) konsumiert wird. Exponiert NICHT die
generische Odoo-RPC-API, sondern eine fokussierte Schnittstelle nur für
Fulfillment-Orders.

## Installation

1. Modul-Ordner `fulfillment_api/` nach `<dein-addons-pfad>/fulfillment_api` kopieren
   (bei dir z.B. in den `addons/`-Ordner, der im docker-compose unter
   `/mnt/extra-addons` gemountet ist).
2. Odoo neu starten, damit der Addon-Pfad neu gescannt wird.
3. In Odoo: **Apps** → "Aktualisieren" (Update Apps List, ggf. zuvor
   Entwicklermodus aktivieren) → nach "Fulfillment API" suchen → **Activate**.

## Konfiguration

Unter **Einstellungen → Technisch → Parameter → Systemparameter** einen neuen
Eintrag anlegen:

| Key | Value |
|---|---|
| `fulfillment_api.incoming_key` | derselbe Wert wie `ODOO_API_KEY` in der Express-`.env` |

Das ist der Shared Secret, mit dem die Express-Schicht sich gegenüber Odoo
ausweist (unabhängig vom Shared Secret zwischen OSS/BSS und Express).

## Voraussetzungen für Produkte

Die Controller suchen Produkte über `default_code` (interne Referenz/SKU).
Stelle sicher, dass die Produkte (Smartphones, Modems, TV-Boxen) in Odoo unter
**Inventory → Produkte** mit der passenden `default_code` angelegt sind, z.B.
`SAMSUNG-S24`, `MODEM-FRITZBOX-7530`.

## Routen

| Methode | Pfad |
|---|---|
| POST | `/api/v1/fulfillment-orders` |
| GET | `/api/v1/fulfillment-orders/<external_ref>` |
| POST | `/api/v1/fulfillment-orders/<external_ref>/cancel` |
| GET | `/api/v1/fulfillment-orders?since=&status=` |

Alle Routen erwarten den Header `X-Api-Key`.

## Bekannte Vereinfachungen (für den Anfang bewusst so gehalten)

- `inTransit` wird heuristisch aus Picking-Status + vorhandener Tracking-Nummer
  abgeleitet, da Odoo selbst keinen eigenen "in Transit"-Status führt. Sobald
  ihr eine echte Carrier-Integration (z.B. Post, DPD) habt, sollte das über
  deren Tracking-Events präzisiert werden.
- Die Rückholungs-Picking-Logik (`REPLACEMENT`/`RETURN`) erstellt einen
  einfachen Wareneingang ohne Verknüpfung zu einer RMA/Reklamationsnummer.
  Falls ihr later ein eigenes RMA-Modul nutzt, sollte das hier andocken statt
  direkt `stock.picking` zu erzeugen.
- Auth ist ein einfacher Shared Secret. Für produktiven Einsatz mit mehreren
  Konsumenten würde sich ein OAuth2-Mechanismus oder mind. Key-Rotation anbieten.
