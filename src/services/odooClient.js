const axios = require('axios');

/**
 * Kapselt die Kommunikation mit dem eigenen Odoo-Custom-Controller
 * (z.B. Modul "fulfillment_api" mit Routen unter /api/v1/...).
 *
 * Bewusst NICHT direkt gegen die generische Odoo XML-RPC/JSON-RPC API,
 * sondern gegen einen schlanken, selbst geschriebenen REST-Controller in Odoo,
 * der bereits die internen Modelle (sale.order, stock.picking) kapselt.
 * Das hält die Odoo-Innenwelt (Modelle, Felder, RPC-Eigenheiten) komplett
 * von dieser Express-Schicht entfernt.
 */
class OdooClient {
  constructor({ baseUrl, apiKey }) {
    this.http = axios.create({
      baseURL: `${baseUrl}/api/v1`,
      timeout: 10000,
      headers: {
        'Content-Type': 'application/json',
        'X-Api-Key': apiKey,
      },
    });
  }

  /**
   * Legt einen Fulfillment-Auftrag in Odoo an.
   * Erwartete Odoo-Controller-Route: POST /api/v1/fulfillment-orders
   */
  async createOrder(payload) {
    const { data } = await this.http.post('/fulfillment-orders', payload);
    return data;
  }

  /**
   * Liest den aktuellen Status eines Fulfillment-Auftrags.
   * Erwartete Odoo-Controller-Route: GET /api/v1/fulfillment-orders/:externalRef
   */
  async getOrderStatus(externalRef) {
    const { data } = await this.http.get(`/fulfillment-orders/${encodeURIComponent(externalRef)}`);
    return data;
  }

  /**
   * Storniert einen Fulfillment-Auftrag, sofern er noch nicht versendet wurde.
   * Erwartete Odoo-Controller-Route: POST /api/v1/fulfillment-orders/:externalRef/cancel
   */
  async cancelOrder(externalRef, reason) {
    const { data } = await this.http.post(
      `/fulfillment-orders/${encodeURIComponent(externalRef)}/cancel`,
      { reason }
    );
    return data;
  }

  /**
   * Listet Aufträge gefiltert nach Status/Zeitraum - z.B. für ein periodisches
   * Abgleich-Polling, falls Webhooks (noch) nicht eingerichtet sind.
   * Erwartete Odoo-Controller-Route: GET /api/v1/fulfillment-orders?since=...&status=...
   */
  async listOrders({ since, status } = {}) {
    const { data } = await this.http.get('/fulfillment-orders', {
      params: { since, status },
    });
    return data;
  }
}

module.exports = OdooClient;
