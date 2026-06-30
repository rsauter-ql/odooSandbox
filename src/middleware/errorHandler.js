/**
 * Zentrales Error-Handling. Unterscheidet zwischen Fehlern, die vom
 * Odoo-Backend kommen (axios-Fehler mit response), und unerwarteten Fehlern.
 */
function errorHandler(err, req, res, next) {
  // Fehler kam als HTTP-Antwort vom Odoo-Controller zurück
  if (err.response) {
    const odooStatus = err.response.status;
    const odooData = err.response.data;

    console.error('[Odoo-Fehler]', odooStatus, odooData);

    // 4xx von Odoo 1:1 durchreichen (z.B. "Order existiert nicht", "ungültiger Status für Cancel")
    if (odooStatus >= 400 && odooStatus < 500) {
      return res.status(odooStatus).json({
        error: 'ODOO_REJECTED_REQUEST',
        message: odooData?.message || 'Odoo hat die Anfrage abgelehnt.',
        odooDetail: odooData,
      });
    }

    // 5xx oder unerwartetes von Odoo -> als Gateway-Fehler behandeln
    return res.status(502).json({
      error: 'ODOO_UNAVAILABLE',
      message: 'Das Odoo-Backend ist momentan nicht erreichbar oder antwortet fehlerhaft.',
    });
  }

  // Verbindungsfehler (Odoo nicht erreichbar, Timeout, etc.)
  if (err.code === 'ECONNREFUSED' || err.code === 'ETIMEDOUT' || err.code === 'ECONNABORTED') {
    console.error('[Verbindungsfehler zu Odoo]', err.code, err.message);
    return res.status(503).json({
      error: 'ODOO_UNAVAILABLE',
      message: 'Verbindung zum Odoo-Backend konnte nicht aufgebaut werden.',
    });
  }

  // Alles andere: unerwarteter interner Fehler
  console.error('[Unerwarteter Fehler]', err);
  res.status(500).json({
    error: 'INTERNAL_ERROR',
    message: 'Ein unerwarteter Fehler ist aufgetreten.',
  });
}

module.exports = { errorHandler };
