require('dotenv').config();
const express = require('express');
const path = require('path');
const axios = require('axios');
const { evaluate } = require('mathjs');

const app = express();
app.use(express.json());

// Serve static files from public directory
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;
const PYTHON_API_URL = process.env.PYTHON_API_URL || 'http://localhost:8000';

// Simple in-memory store for user history (for now)
const userSessions = {};

/**
 * Basic input sanitization using mathjs.
 */
function sanitizeExpression(expr) {
    try {
        const testExpr = expr.replace(/\*\*/g, '^');
        evaluate(testExpr, { x: 1 });
        return true;
    } catch (e) {
        return false;
    }
}

// Middleware to handle simple session IDs
app.use((req, res, next) => {
    const userId = req.headers['x-user-id'] || 'anonymous';
    if (!userSessions[userId]) {
        userSessions[userId] = { history: [] };
    }
    req.user = userSessions[userId];
    req.userId = userId;
    next();
});

// --- API Endpoints ---

app.post('/api/analyze', async (req, res) => {
    const { expression, interval, variable, max_deriv_order } = req.body;

    if (!expression) {
        return res.status(400).json({ error: 'Expression is required' });
    }

    if (!sanitizeExpression(expression)) {
        return res.status(400).json({ error: 'Invalid mathematical expression' });
    }

    try {
        const response = await axios.post(`${PYTHON_API_URL}/analyze`, {
            expression,
            interval,
            variable,
            max_deriv_order
        });

        const analysis = response.data;
        req.user.history.push({ type: 'analysis', expression, result: analysis, timestamp: new Date() });
        res.json(analysis);
    } catch (error) {
        const detail = error.response?.data?.detail || error.message;
        res.status(error.response?.status || 500).json({ error: detail });
    }
});

// UPGRADED: enriched with tol, max_deriv_order, use_mpmath
app.post('/api/integrate', async (req, res) => {
    const { expression, interval, n, variable, use_mpmath, tol, max_deriv_order } = req.body;

    if (!expression) {
        return res.status(400).json({ error: 'Expression is required' });
    }

    if (!sanitizeExpression(expression)) {
        return res.status(400).json({ error: 'Invalid mathematical expression' });
    }

    try {
        const payload = {
            expression,
            interval,
            variable,
        };
        if (n !== undefined && n !== null) payload.n = n;
        if (use_mpmath !== undefined) payload.use_mpmath = use_mpmath;
        if (tol !== undefined && tol !== null) payload.tol = parseFloat(tol);
        if (max_deriv_order !== undefined && max_deriv_order !== null) payload.max_deriv_order = parseInt(max_deriv_order);

        const response = await axios.post(`${PYTHON_API_URL}/integrate`, payload);

        const result = response.data;
        req.user.history.push({ type: 'integration', expression, result, timestamp: new Date() });
        res.json(result);
    } catch (error) {
        const detail = error.response?.data?.detail || error.message;
        res.status(error.response?.status || 500).json({ error: detail });
    }
});

// NEW: side-by-side NumPy vs mpmath comparison
app.post('/api/integrate/compare', async (req, res) => {
    const { expression, interval, n, variable, tol, max_deriv_order } = req.body;

    if (!expression) {
        return res.status(400).json({ error: 'Expression is required' });
    }

    if (!sanitizeExpression(expression)) {
        return res.status(400).json({ error: 'Invalid mathematical expression' });
    }

    try {
        const payload = {
            expression,
            interval,
            variable,
        };
        if (n !== undefined && n !== null) payload.n = n;
        if (tol !== undefined && tol !== null) payload.tol = parseFloat(tol);
        if (max_deriv_order !== undefined && max_deriv_order !== null) payload.max_deriv_order = parseInt(max_deriv_order);

        const response = await axios.post(`${PYTHON_API_URL}/integrate/compare`, payload);

        const result = response.data;
        req.user.history.push({ type: 'comparison', expression, result, timestamp: new Date() });
        res.json(result);
    } catch (error) {
        const detail = error.response?.data?.detail || error.message;
        res.status(error.response?.status || 500).json({ error: detail });
    }
});

// NEW: high-precision mpmath convenience endpoint
app.post('/api/integrate/high-precision', async (req, res) => {
    const { expression, interval, n, variable, dps, tol } = req.body;

    if (!expression) {
        return res.status(400).json({ error: 'Expression is required' });
    }

    if (!sanitizeExpression(expression)) {
        return res.status(400).json({ error: 'Invalid mathematical expression' });
    }

    try {
        const payload = {
            expression,
            interval,
            variable,
        };
        if (n !== undefined && n !== null) payload.n = n;
        if (dps !== undefined && dps !== null) payload.dps = parseInt(dps);
        if (tol !== undefined && tol !== null) payload.tol = parseFloat(tol);

        const response = await axios.post(`${PYTHON_API_URL}/integrate/high-precision`, payload);

        const result = response.data;
        req.user.history.push({ type: 'high_precision', expression, result, timestamp: new Date() });
        res.json(result);
    } catch (error) {
        const detail = error.response?.data?.detail || error.message;
        res.status(error.response?.status || 500).json({ error: detail });
    }
});

app.get('/api/history', (req, res) => {
    res.json({ history: req.user.history });
});

// Catch-all for SPA fallback — use a middleware instead of wildcard route
app.use((req, res, next) => {
    // Only serve index.html for non-API, non-static requests
    if (!req.path.startsWith('/api') && !req.path.includes('.')) {
        return res.sendFile(path.join(__dirname, 'public', 'index.html'));
    }
    next();
});

app.listen(PORT, () => {
    console.log(`Quadrature Web App running on port ${PORT}`);
    console.log(`Proxying to Python API at ${PYTHON_API_URL}`);
    console.log(`Open http://localhost:${PORT} in your browser`);
});