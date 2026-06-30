const express = require('express');
const { validateBody } = require('../middleware/validate');
const { createOrderSchema, cancelOrderSchema } = require('../middleware/schemas');
const { mapOdooStateToExternal } = require('../services/statusMapping');

function buildOrdersRouter(odooClient) {
  const router = express.Router();

  /**
   * POST /api/orders
   * Legt einen neuen Fulfillment-Auftrag an (Neuversand, Ersatzgerät oder Rückholung).
   *
   * Das OSS/BSS übergibt eine eigene externalRef (z.B. Bestell- oder Ticketnummer),
   * über die der Auftrag später beim Status-Abruf wiedergefunden wird. Diese Referenz
   * ist absichtlich der Schlüssel nach aussen - nicht die interne Odoo-Order-ID.
   */
  router.post('/', validateBody(createOrderSchema), async (req, res, next) => {
    try {
      const odooResponse = await odooClient.createOrder(req.validatedBody);

      res.status(201).json({
        externalRef: req.validatedBody.externalRef,
        status: mapOdooStateToExternal(odooResponse.state, odooResponse.inTransit),
        createdAt: odooResponse.createdAt,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/orders/:externalRef
   * Liefert den aktuellen Status eines Auftrags in der stabilen externen Sicht.
   */
  router.get('/:externalRef', async (req, res, next) => {
    try {
      const odooResponse = await odooClient.getOrderStatus(req.params.externalRef);

      if (!odooResponse) {
        return res.status(404).json({
          error: 'ORDER_NOT_FOUND',
          message: `Kein Auftrag mit externalRef "${req.params.externalRef}" gefunden.`,
        });
      }

      res.json({
        externalRef: req.params.externalRef,
        status: mapOdooStateToExternal(odooResponse.state, odooResponse.inTransit),
        orderType: odooResponse.orderType,
        trackingNumber: odooResponse.trackingNumber || null,
        carrier: odooResponse.carrier || null,
        lastUpdatedAt: odooResponse.lastUpdatedAt,
        // Bei REPLACEMENT/RETURN: Status der Rückholung separat, da zwei Warenflüsse
        // (Outbound neues Gerät + Inbound altes Gerät) unabhängig voneinander laufen können
        returnStatus: odooResponse.returnState
          ? mapOdooStateToExternal(odooResponse.returnState, odooResponse.returnInTransit)
          : null,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/orders/:externalRef/cancel
   * Storniert einen Auftrag, sofern er in Odoo noch stornierbar ist
   * (z.B. noch nicht versendet). Odoo selbst entscheidet/validiert das;
   * diese Schicht reicht nur durch.
   */
  router.post('/:externalRef/cancel', validateBody(cancelOrderSchema), async (req, res, next) => {
    try {
      const odooResponse = await odooClient.cancelOrder(
        req.params.externalRef,
        req.validatedBody.reason
      );

      res.json({
        externalRef: req.params.externalRef,
        status: mapOdooStateToExternal(odooResponse.state),
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/orders
   * Listet Aufträge, optional gefiltert nach Status und Zeitraum.
   * Nützlich für periodisches Polling als Übergangslösung, bevor Webhooks
   * vom Odoo-Controller zum OSS/BSS eingerichtet sind.
   *
   * Query-Parameter: ?since=2026-06-01&status=PROCESSING
   */
  router.get('/', async (req, res, next) => {
    try {
      const { since, status } = req.query;
      const odooResponse = await odooClient.listOrders({ since, status });

      const orders = (odooResponse.orders || []).map((o) => ({
        externalRef: o.externalRef,
        status: mapOdooStateToExternal(o.state, o.inTransit),
        orderType: o.orderType,
        lastUpdatedAt: o.lastUpdatedAt,
      }));

      res.json({ orders, count: orders.length });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = buildOrdersRouter;
