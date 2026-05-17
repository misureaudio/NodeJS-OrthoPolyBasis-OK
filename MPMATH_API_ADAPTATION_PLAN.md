# Node.js Quadrature Web App — MPMath API Adaptation Plan

## Objective

Adapt the existing `quadrature-web-app` (Node.js/Express + vanilla JS SPA) to fully expose and interact with the augmented web API surface provided by `api_new/main_mod4intv_mpmath_dbg1.py`, which extends the baseline `main_mod4intv.py` with mpmath-aware endpoints, tolerance controls, side-by-side comparison, and enriched analysis responses.

---

## 1. Summary of New Python API Capabilities

The new API (`main_mod4intv_mpmath_dbg1.py`) introduces **8 changes** (C1–C8) over the baseline:

| Change | What Changed | Impact on Node.js App |
|--------|-------------|----------------------|
| **C1** | `IntegrationRequest` gains `tol` and `max_deriv_order` fields | Backend must forward these; frontend needs UI controls |
| **C2** | New `CompareIntegrationRequest` model | New proxy route + new UI operation needed |
| **C3** | New `HighPrecisionIntegrationRequest` model (dps, tight tol) | New proxy route + new UI operation needed |
| **C4** | `/analyze` response enriched with 8 new fields | Frontend must render additional analysis details |
| **C5** | `/integrate` validates tolerance, passes `tol` through, adds diagnostic fields (`mpmath_requested`, `tolerance_used`) | Backend forwards `tol`; frontend displays diagnostics |
| **C6** | `_estimate_agreement_digits()` helper (internal) | No direct impact — used by C7 endpoint |
| **C7** | New `POST /integrate/compare` endpoint (NumPy vs mpmath side-by-side) | New proxy route + new UI operation needed |
| **C8** | New `POST /integrate/high-precision` endpoint (mpmath convenience) | New proxy route + new UI operation needed |

---

## 2. Backend Changes (`index.js`)

### 2A — Enrich `/api/integrate` Proxy Payload

**Current behavior:** Forwards `{expression, interval, n?, variable}` only.

**Required change:** Add `tol`, `max_deriv_order`, and `use_mpmath` to the forwarded payload so the Python API can use its new tolerance validation and mpmath path.

```javascript
// In /api/integrate handler:
const response = await axios.post(`${PYTHON_API_URL}/integrate`, {
    expression,
    interval,
    n,
    variable,
    use_mpmath,          // NEW: forwarded from client
    tol,                 // NEW: convergence tolerance (optional)
    max_deriv_order      // NEW: for auto-analysis when n is None
});
```

### 2B — Enrich `/api/analyze` Response Handling

**Current behavior:** Passes through the full Python response as-is.

**Required change:** No structural change needed — the existing pass-through already forwards all fields. The new C4 fields (`interval_type`, `decay_type`, `decay_rate`, `hermite_compatible`, `degree_criteria`, `left_singularity_alpha`, `right_singularity_beta`, `has_algebraic_endpoint_singularity`) will arrive automatically. The frontend must be updated to render them (see §3).

### 2C — New Proxy Route: `POST /api/integrate/compare`

```javascript
app.post('/api/integrate/compare', async (req, res) => {
    const { expression, interval, n, variable, tol, max_deriv_order } = req.body;

    if (!expression || !sanitizeExpression(expression)) {
        return res.status(400).json({ error: 'Valid mathematical expression is required' });
    }

    try {
        const response = await axios.post(`${PYTHON_API_URL}/integrate/compare`, {
            expression, interval, n, variable, tol, max_deriv_order
        });
        req.user.history.push({ type: 'comparison', expression, result: response.data, timestamp: new Date() });
        res.json(response.data);
    } catch (error) {
        const detail = error.response?.data?.detail || error.message;
        res.status(error.response?.status || 500).json({ error: detail });
    }
});
```

### 2D — New Proxy Route: `POST /api/integrate/high-precision`

```javascript
app.post('/api/integrate/high-precision', async (req, res) => {
    const { expression, interval, n, variable, dps, tol } = req.body;

    if (!expression || !sanitizeExpression(expression)) {
        return res.status(400).json({ error: 'Valid mathematical expression is required' });
    }

    try {
        const response = await axios.post(`${PYTHON_API_URL}/integrate/high-precision`, {
            expression, interval, n, variable, dps, tol
        });
        req.user.history.push({ type: 'high_precision', expression, result: response.data, timestamp: new Date() });
        res.json(response.data);
    } catch (error) {
        const detail = error.response?.data?.detail || error.message;
        res.status(error.response?.status || 500).json({ error: detail });
    }
});
```

### 2E — Middleware Path Matching Update

**Current behavior:** Middleware at line 137 matches `request.url.path in ("/analyze", "/integrate")`.

**Required change:** The new API uses `request.url.path.startswith(("/analyze", "/integrate"))` (line 133 of the Python file). No Node.js middleware change is needed for this — it's a Python-side concern. However, ensure the Node.js proxy routes above are registered **before** the SPA catch-all middleware so they are not intercepted by `index.html` serving.

---

## 3. Frontend Changes (`public/app.js`)

### 3A — New Input Controls in HTML (`public/index.html`)

Add to the "Mathematical Expression" input panel:

1. **Convergence Tolerance** field (optional, default shown as `1e-12`):
   ```html
   <input type="text" id="tolerance" placeholder="e.g., 1e-12 (default)"
          class="w-full px-3 py-2 border ...">
   ```

2. **Use mpmath** checkbox:
   ```html
   <label class="flex items-center space-x-2">
       <input type="checkbox" id="use_mpmath" class="form-checkbox h-5 w-5 text-blue-600">
       <span class="text-sm font-medium text-gray-700">Use mpmath (arbitrary precision)</span>
   </label>
   ```

3. **Action Buttons** — add two new buttons:
   ```html
   <button id="compare-btn" class="flex-1 px-6 py-3 bg-purple-600 ...">
       Compare NumPy vs mpmath
   </button>
   <button id="high-precision-btn" class="flex-1 px-6 py-3 bg-orange-600 ...">
       High-Precision (mpmath)
   </button>
   ```

### 3B — Enriched Analysis Results Display

Add new result fields to the "Analysis Results" section in `index.html`:

| Field | Label | Notes |
|-------|-------|-------|
| `interval_type` | Interval Type | e.g., finite, semi-infinite, infinite |
| `decay_type` | Decay Type | e.g., exponential, polynomial, none |
| `decay_rate` | Decay Rate | Numeric or N/A |
| `hermite_compatible` | Hermite Compatible | Yes/No |
| `degree_criteria` | Degree Criteria | Comma-separated list |
| `left_singularity_alpha` | Left Singularity α | Numeric |
| `right_singularity_beta` | Right Singularity β | Numeric |
| `has_algebraic_endpoint_singularity` | Algebraic Endpoint Singularity | Yes/No |

These should be rendered in a collapsible "Advanced Details" subsection to avoid cluttering the primary results.

### 3C — Integration Results Diagnostic Fields

Add to the "Integration Result" section:

| Field | Label | Notes |
|-------|-------|-------|
| `mpmath_requested` | mpmath Used | Yes/No |
| `tolerance_used` | Tolerance Used | Scientific notation |

### 3D — New Comparison Results Section

Add a new results panel (similar to analysis/integration panels):

```html
<div id="comparison-results" class="hidden bg-white rounded-lg shadow p-6">
    <h2>NumPy vs mpmath Comparison</h2>
    <!-- Two-column layout: NumPy result | mpmath result -->
    <!-- Agreement metrics row -->
    <!-- Recommendation badge -->
</div>
```

Rendered fields from the `/integrate/compare` response:
- `numpy_result.{value, family_used, n_nodes, converged, error_estimate}`
- `mpmath_result.{value, family_used, n_nodes, converged, error_estimate}`
- `value_difference` — absolute difference between results
- `agreement_digits` — number of agreeing significant digits
- `recommendation` — one of: "use_numpy", "use_mpmath", "investigate"

### 3E — New High-Precision Results Section

A simplified integration result panel that always shows mpmath was used and the tolerance applied. Can reuse the existing integration results rendering with a visual indicator (e.g., orange badge) showing "High-Precision Mode".

### 3F — Frontend JavaScript Changes (`app.js`)

1. **New DOM element references** in `constructor()`:
   ```javascript
   tolerance: document.getElementById('tolerance'),
   useMpmath: document.getElementById('use_mpmath'),
   compareBtn: document.getElementById('compare-btn'),
   highPrecisionBtn: document.getElementById('high-precision-btn'),
   comparisonResults: document.getElementById('comparison-results'),
   ```

2. **New event listeners** in `init()`:
   ```javascript
   this.elements.compareBtn.addEventListener('click', () => this.handleCompare());
   this.elements.highPrecisionBtn.addEventListener('click', () => this.handleHighPrecision());
   ```

3. **New handler methods:**
   - `handleCompare()` — builds payload with `{expression, interval, variable, n?, tol?, max_deriv_order}`, calls `/api/integrate/compare`, renders comparison results
   - `handleHighPrecision()` — builds payload with `{expression, interval, variable, n?, dps?, tol?}`, calls `/api/integrate/high-precision`, renders HP result

4. **Updated `handleIntegrate()`:** Include `use_mpmath` and `tol` in the payload:
   ```javascript
   const payload = {
       expression,
       variable: this.elements.variable.value || 'x',
       interval: [parseFloat(this.elements.intervalA.value), parseFloat(this.elements.intervalB.value)],
       use_mpmath: this.elements.useMpmath.checked,
       tol: this.elements.tolerance.value ? parseFloat(this.elements.tolerance.value) : undefined,
   };
   ```

5. **Updated `renderAnalysisResults()`:** Render the 8 new C4 fields in an advanced details section.

6. **Updated `renderIntegrationResults()`:** Display `mpmath_requested` and `tolerance_used` diagnostic fields.

7. **New `renderComparisonResults(data)`:** Side-by-side NumPy vs mpmath display with agreement metrics and recommendation badge (color-coded: green for "use_numpy", orange for "use_mpmath", red for "investigate").

8. **Updated `renderHistory()`:** Handle new history types `'comparison'` and `'high_precision'` with appropriate icons/labels.

---

## 4. Implementation Order

| Step | File(s) | Description |
|------|---------|-------------|
| **1** | `index.js` | Add `tol`, `max_deriv_order`, `use_mpmath` to `/api/integrate` proxy payload |
| **2** | `index.js` | Add new proxy routes: `/api/integrate/compare`, `/api/integrate/high-precision` |
| **3** | `public/index.html` | Add tolerance input, mpmath checkbox, two new action buttons |
| **4** | `public/index.html` | Add enriched analysis fields (collapsible advanced section) |
| **5** | `public/index.html` | Add comparison results panel and HP diagnostic indicators |
| **6** | `public/app.js` | Wire up new DOM elements, event listeners, handler methods |
| **7** | `public/app.js` | Implement `renderComparisonResults()` with side-by-side layout |
| **8** | `public/app.js` | Update `renderAnalysisResults()` for C4 fields |
| **9** | `public/style.css` | Minor styling for comparison panel (two-column grid, recommendation badges) |

---

## 5. No Changes Required To

- `package.json` — no new npm dependencies needed; all changes are structural/logical
- Python API files — the target API (`main_mod4intv_mpmath_dbg1.py`) is already complete
- Session management — existing in-memory model works for new operation types

---

## 6. Testing Checklist

After implementation, verify each of these scenarios:

- [ ] Basic integration without `tol` or `use_mpmath` still works (backward compatibility)
- [ ] Integration with `use_mpmath=true` checkbox returns correct mpmath result
- [ ] Custom tolerance value is forwarded and reflected in `tolerance_used` response field
- [ ] `/integrate/compare` returns both NumPy and mpmath results with agreement digits
- [ ] Recommendation badge shows correct color (green/orange/red) based on agreement
- [ ] `/integrate/high-precision` returns result with `mpmath_used: true`
- [ ] Enriched analysis response displays all 8 new C4 fields correctly
- [ ] History panel shows comparison and high_precision entries with distinct icons