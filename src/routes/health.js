const express = require('express');

function buildHealthRouter(odooClient) {
  const router = express.Router();

  /**
   * GET /health
   * Einfacher Liveness-Check ohne Odoo-Abhängigkeit (für Load Balancer / Container-Healthcheck).
   */
  router.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  /**
   * GET /health/ready
   * Readiness-Check inkl. Odoo-Erreichbarkeit - relevant um zu erkennen,
   * ob die API zwar läuft, aber das Odoo-Backend nicht erreichbar ist.
   */
  router.get('/health/ready', async (req, res) => {
    try {
      await odooClient.listOrders({ since: null, status: null });
      res.json({ status: 'ok', odoo: 'reachable' });
    } catch (err) {
      res.status(503).json({ status: 'degraded', odoo: 'unreachable', detail: err.message });
    }
  });

  return router;
}

module.exports = buildHealthRouter;
