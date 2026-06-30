/**
 * Einfacher Shared-Secret-Schutz für den Anfang.
 * Das OSS/BSS sendet den Key im Header "X-Api-Key".
 *
 * Für den produktiven Einsatz (mehrere Konsumenten, Rotation, Audit-Trail)
 * würde sich später z.B. OAuth2 Client Credentials oder mTLS anbieten -
 * für den Start reicht ein Shared Secret, um nicht jeden Endpoint offen zu lassen.
 */
function requireApiKey(req, res, next) {
  const providedKey = req.header('X-Api-Key');
  const expectedKey = process.env.API_INCOMING_KEY;

  if (!expectedKey) {
    // Fail-safe: wenn kein Key konfiguriert ist, blockieren statt offen lassen
    return res.status(500).json({
      error: 'SERVER_MISCONFIGURED',
      message: 'API_INCOMING_KEY ist serverseitig nicht konfiguriert.',
    });
  }

  if (!providedKey || providedKey !== expectedKey) {
    return res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'Ungültiger oder fehlender API-Key.',
    });
  }

  next();
}

module.exports = { requireApiKey };
