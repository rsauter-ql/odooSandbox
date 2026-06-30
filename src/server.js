require('dotenv').config();

const express = require('express');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const OdooClient = require('./services/odooClient');
const { requireApiKey } = require('./middleware/auth');
const { errorHandler } = require('./middleware/errorHandler');
const buildOrdersRouter = require('./routes/orders');
const buildHealthRouter = require('./routes/health');

const app = express();
const port = process.env.PORT || 3000;

// --- Odoo-Client einmalig instanziieren und in die Routen injizieren ---
const odooClient = new OdooClient({
  baseUrl: process.env.ODOO_BASE_URL,
  apiKey: process.env.ODOO_API_KEY,
});

// --- Globale Middleware ---
app.use(helmet());
app.use(express.json({ limit: '1mb' }));
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// Rate-Limiting: schützt gegen versehentliche Schleifen/Retries aus OSS/BSS
// und gegen Missbrauch. Werte sind ein konservativer Startpunkt, nicht final.
const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120, // 120 Requests pro Minute pro IP
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(limiter);

// --- Routen ---
// Health-Checks bewusst ohne API-Key, damit Monitoring/Load Balancer
// nicht den Shared-Secret kennen müssen.
app.use('/', buildHealthRouter(odooClient));

// Fachliche Endpunkte: geschützt durch API-Key
app.use('/api/orders', requireApiKey, buildOrdersRouter(odooClient));

// --- 404 für alles Unbekannte ---
app.use((req, res) => {
  res.status(404).json({ error: 'NOT_FOUND', message: 'Endpoint existiert nicht.' });
});

// --- Zentrales Error-Handling (muss als letztes registriert werden) ---
app.use(errorHandler);

app.listen(port, () => {
  console.log(`Odoo-Fulfillment-API läuft auf Port ${port} (${process.env.NODE_ENV || 'development'})`);
  console.log(`Odoo-Backend: ${process.env.ODOO_BASE_URL}`);
});
