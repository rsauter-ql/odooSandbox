/**
 * Statusmapping: Odoo-interne Picking-/Order-Stati -> stabile externe API-Sicht.
 *
 * Zweck: Das OSS/BSS soll NIE direkt von Odoo-internen Statuswerten abhängen.
 * Ändert sich morgen ein interner Odoo-Prozessschritt (z.B. neue Packstation-Stufe),
 * bleibt die externe Schnittstelle stabil, solange wir hier nur die Mapping-Tabelle pflegen.
 *
 * Externe Stati (das, was OSS/BSS sieht):
 *   CREATED      - Order wurde angelegt, noch keine Lagerbewegung gestartet
 *   PROCESSING   - Lieferung/Rückholung ist in Bearbeitung (gepickt, verpackt, etc.)
 *   SHIPPED      - Ware hat das Lager verlassen (bei RETURN: Abholung bestätigt)
 *   DELIVERED    - Zustellung beim Kunden bestätigt (bei RETURN: Wareneingang im Lager bestätigt)
 *   CANCELLED    - Auftrag wurde storniert
 *   EXCEPTION    - Etwas ist hängen geblieben / braucht manuelle Klärung (z.B. Backorder)
 */

const ODOO_STATE_TO_EXTERNAL = {
  draft: 'CREATED',
  waiting: 'CREATED',
  confirmed: 'PROCESSING',
  assigned: 'PROCESSING',
  partially_available: 'EXCEPTION',
  done: 'DELIVERED',
  cancel: 'CANCELLED',
};

// stock.picking kennt zusätzlich den Zustand "in Transit", den wir über ein eigenes
// Feld im Custom-Controller mitliefern (siehe Odoo-Controller-Skizze), da Odoo das
// nicht nativ als state-Wert führt, sondern wir es selbst aus Carrier-Tracking ableiten.
function mapOdooStateToExternal(odooState, isInTransit = false) {
  if (odooState === 'assigned' && isInTransit) {
    return 'SHIPPED';
  }
  return ODOO_STATE_TO_EXTERNAL[odooState] || 'EXCEPTION';
}

const ORDER_TYPES = {
  NEW_SHIPMENT: 'NEW_SHIPMENT',     // Neuversand, z.B. neues Smartphone
  REPLACEMENT: 'REPLACEMENT',       // Ersatzgerät (Tausch defekt -> neu)
  RETURN: 'RETURN',                 // Rückholung (Gerät kommt zurück ins Lager)
};

module.exports = {
  mapOdooStateToExternal,
  ORDER_TYPES,
};
