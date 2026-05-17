// Quadrature Analyzer Frontend Application (v2 — mpmath-aware)

class QuadratureApp {
    constructor() {
        this.userId = this.generateUserId();
        this.apiBase = window.location.origin;
        
        // Cache DOM elements
        this.elements = {
            expression: document.getElementById('expression'),
            variable: document.getElementById('variable'),
            maxDerivOrder: document.getElementById('max_deriv_order'),
            intervalA: document.getElementById('interval_a'),
            intervalB: document.getElementById('interval_b'),
            integrationN: document.getElementById('integration_n'),
            tolerance: document.getElementById('tolerance'),
            useMpmath: document.getElementById('use_mpmath'),
            analyzeBtn: document.getElementById('analyze-btn'),
            integrateBtn: document.getElementById('integrate-btn'),
            compareBtn: document.getElementById('compare-btn'),
            highPrecisionBtn: document.getElementById('high-precision-btn'),
            loading: document.getElementById('loading'),
            errorDisplay: document.getElementById('error-display'),
            errorMessage: document.getElementById('error-message'),
            analysisResults: document.getElementById('analysis-results'),
            integrationResults: document.getElementById('integration-results'),
            comparisonResults: document.getElementById('comparison-results'),
            historyList: document.getElementById('history-list'),
            userIdDisplay: document.getElementById('user-id-display'),
            changeUserBtn: document.getElementById('change-user-btn')
        };

        this.init();
    }

    init() {
        // Set user ID display
        this.elements.userIdDisplay.textContent = `User: ${this.userId}`;

        // Attach event listeners
        this.elements.analyzeBtn.addEventListener('click', () => this.handleAnalyze());
        this.elements.integrateBtn.addEventListener('click', () => this.handleIntegrate());
        this.elements.compareBtn.addEventListener('click', () => this.handleCompare());
        this.elements.highPrecisionBtn.addEventListener('click', () => this.handleHighPrecision());
        this.elements.changeUserBtn.addEventListener('click', () => this.handleChangeUser());

        // Allow Enter key to trigger analyze
        this.elements.expression.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.handleAnalyze();
        });

        // Load initial history
        this.loadHistory();
    }

    generateUserId() {
        return 'user_' + Math.random().toString(36).substr(2, 9);
    }

    async handleChangeUser() {
        const newId = prompt('Enter a unique user ID:', this.userId);
        if (newId && newId.trim()) {
            this.userId = newId.trim();
            this.elements.userIdDisplay.textContent = `User: ${this.userId}`;
            localStorage.setItem('quadrature_user_id', this.userId);
            await this.loadHistory();
        }
    }

    async loadHistory() {
        try {
            const response = await fetch(`${this.apiBase}/api/history`, {
                headers: { 'x-user-id': this.userId }
            });
            
            if (!response.ok) throw new Error('Failed to load history');
            
            const data = await response.json();
            this.renderHistory(data.history || []);
        } catch (error) {
            console.error('Error loading history:', error);
            this.elements.historyList.innerHTML = '<p class="text-sm text-red-600 italic">Failed to load history</p>';
        }
    }

    renderHistory(history) {
        if (!history || history.length === 0) {
            this.elements.historyList.innerHTML = '<p class="text-sm text-gray-500 italic">No history yet...</p>';
            return;
        }

        const typeLabels = {
            'analysis': '\u{1F4CA} Analysis',
            'integration': '\u{1F9FE} Integration',
            'comparison': '\u2696\uFE0F Comparison',
            'high_precision': '\u{1F52D} High-Precision'
        };

        const html = history.slice(-10).reverse().map(item => {
            const date = new Date(item.timestamp).toLocaleString();
            const type = typeLabels[item.type] || item.type;
            return `
                <div class="p-3 bg-gray-50 rounded border border-gray-200">
                    <div class="flex justify-between items-start">
                        <span class="text-xs font-medium text-indigo-600">${type}</span>
                        <span class="text-xs text-gray-400">${date}</span>
                    </div>
                    <p class="text-sm text-gray-700 mt-1 font-mono">${item.expression}</p>
                </div>
            `;
        }).join('');

        this.elements.historyList.innerHTML = html;
    }

    // --- Build common payload from form inputs ---
    buildBasePayload() {
        const expression = this.elements.expression.value.trim();
        const nValue = this.elements.integrationN.value.trim();
        const tolValue = this.elements.tolerance.value.trim();

        const payload = {
            expression,
            variable: this.elements.variable.value || 'x',
            interval: [
                parseFloat(this.elements.intervalA.value),
                parseFloat(this.elements.intervalB.value)
            ],
            max_deriv_order: parseInt(this.elements.maxDerivOrder.value) || 6
        };

        if (nValue) payload.n = parseInt(nValue);
        if (tolValue) payload.tol = parseFloat(tolValue);

        return payload;
    }

    // --- Analyze ---
    async handleAnalyze() {
        const expression = this.elements.expression.value.trim();
        if (!expression) {
            this.showError('Please enter a mathematical expression');
            return;
        }

        const payload = {
            expression,
            variable: this.elements.variable.value || 'x',
            max_deriv_order: parseInt(this.elements.maxDerivOrder.value) || 6,
            interval: [
                parseFloat(this.elements.intervalA.value),
                parseFloat(this.elements.intervalB.value)
            ]
        };

        await this.makeApiCall('/api/analyze', payload, 'analysis');
    }

    // --- Integrate (with mpmath + tol support) ---
    async handleIntegrate() {
        const expression = this.elements.expression.value.trim();
        if (!expression) {
            this.showError('Please enter a mathematical expression');
            return;
        }

        const payload = this.buildBasePayload();
        payload.use_mpmath = this.elements.useMpmath.checked;

        await this.makeApiCall('/api/integrate', payload, 'integration');
    }

    // --- Compare (NumPy vs mpmath) ---
    async handleCompare() {
        const expression = this.elements.expression.value.trim();
        if (!expression) {
            this.showError('Please enter a mathematical expression');
            return;
        }

        const payload = this.buildBasePayload();
        // compare endpoint does not need use_mpmath — it runs both internally

        await this.makeApiCall('/api/integrate/compare', payload, 'comparison');
    }

    // --- High-Precision (mpmath convenience) ---
    async handleHighPrecision() {
        const expression = this.elements.expression.value.trim();
        if (!expression) {
            this.showError('Please enter a mathematical expression');
            return;
        }

        const payload = {
            expression,
            variable: this.elements.variable.value || 'x',
            interval: [
                parseFloat(this.elements.intervalA.value),
                parseFloat(this.elements.intervalB.value)
            ]
        };

        const nValue = this.elements.integrationN.value.trim();
        if (nValue) payload.n = parseInt(nValue);

        // dps is informational; default 80 per Python API
        // tol defaults to 1e-20 in the Python HP endpoint, but allow override
        const tolValue = this.elements.tolerance.value.trim();
        if (tolValue) {
            payload.dps = 80;
            payload.tol = parseFloat(tolValue);
        }

        await this.makeApiCall('/api/integrate/high-precision', payload, 'high_precision');
    }

    // --- Generic API caller ---
    async makeApiCall(endpoint, payload, type) {
        // Show loading state
        this.showLoading(true);
        this.hideError();
        
        try {
            const response = await fetch(`${this.apiBase}${endpoint}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-user-id': this.userId
                },
                body: JSON.stringify(payload)
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || 'Request failed');
            }

            // Update UI based on type
            if (type === 'analysis') {
                this.renderAnalysisResults(data);
            } else if (type === 'integration') {
                this.renderIntegrationResults(data);
            } else if (type === 'comparison') {
                this.renderComparisonResults(data);
            } else if (type === 'high_precision') {
                // Reuse integration renderer but with HP indicator
                this.renderHighPrecisionResults(data);
            }

            // Reload history to include new entry
            await this.loadHistory();

        } catch (error) {
            this.showError(error.message || 'An unexpected error occurred');
        } finally {
            this.showLoading(false);
        }
    }

    // --- Render Analysis Results (with C4 advanced fields) ---
    renderAnalysisResults(data) {
        this.elements.analysisResults.classList.remove('hidden');
        
        // Primary fields
        document.getElementById('rec-family').textContent = data.recommended_family;
        document.getElementById('confidence').textContent = data.confidence;
        document.getElementById('reason').textContent = data.recommendation_reason;
        document.getElementById('min-n').textContent = data.suggested_min_n;
        document.getElementById('max-n').textContent = data.suggested_max_n;
        document.getElementById('deriv-growth').textContent = data.derivative_growth;
        document.getElementById('is-periodic').textContent = data.is_periodic ? 'Yes' : 'No';

        // Singularities
        const singContainer = document.getElementById('singularities-container');
        const singList = document.getElementById('singularities-list');
        
        if (data.singularities && data.singularities.length > 0) {
            singContainer.classList.remove('hidden');
            singList.innerHTML = data.singularities.map(s => 
                `<li>${s.location} (${s.type})</li>`
            ).join('');
        } else {
            singContainer.classList.add('hidden');
        }

        // C4: Advanced fields
        document.getElementById('interval-type').textContent = data.interval_type || 'N/A';
        document.getElementById('decay-type').textContent = data.decay_type || 'N/A';
        document.getElementById('decay-rate').textContent = data.decay_rate != null ? String(data.decay_rate) : 'N/A';
        document.getElementById('hermite-compatible').textContent = data.hermite_compatible ? 'Yes' : (data.hermite_compatible === false ? 'No' : 'N/A');
        document.getElementById('degree-criteria').textContent = (data.degree_criteria && data.degree_criteria.length > 0) 
            ? data.degree_criteria.join(', ') : 'N/A';
        document.getElementById('left-sing-alpha').textContent = data.left_singularity_alpha != null ? String(data.left_singularity_alpha) : 'N/A';
        document.getElementById('right-sing-beta').textContent = data.right_singularity_beta != null ? String(data.right_singularity_beta) : 'N/A';
        document.getElementById('algebraic-endpoint-sing').textContent = data.has_algebraic_endpoint_singularity 
            ? 'Yes' : (data.has_algebraic_endpoint_singularity === false ? 'No' : 'N/A');
    }

    // --- Render Integration Results (with C5 diagnostics) ---
    renderIntegrationResults(data) {
        this.elements.integrationResults.classList.remove('hidden');
        
        // Integral value
        const valueEl = document.getElementById('integral-value');
        if (data.value !== null && data.value !== undefined) {
            valueEl.textContent = typeof data.value === 'number' ? data.value.toExponential(6) : String(data.value);
            valueEl.className = 'mt-1 text-2xl font-bold text-green-600';
        } else {
            valueEl.textContent = 'Divergent or undefined';
            valueEl.className = 'mt-1 text-2xl font-bold text-red-500';
        }

        document.getElementById('int-family').textContent = data.family_used;
        document.getElementById('int-nodes').textContent = data.n_nodes;
        document.getElementById('converged').textContent = data.converged ? '\u2713 Yes' : '\u2717 No';

        // C5: Diagnostic fields
        const mpmathEl = document.getElementById('mpmath-used');
        if (data.mpmath_requested) {
            mpmathEl.textContent = 'Yes (arbitrary precision)';
            mpmathEl.className = 'mt-1 text-purple-600 font-medium';
        } else {
            mpmathEl.textContent = 'No (float64)';
            mpmathEl.className = 'mt-1 text-blue-600 font-medium';
        }

        const tolEl = document.getElementById('tolerance-used');
        if (data.tolerance_used !== null && data.tolerance_used !== undefined) {
            tolEl.textContent = typeof data.tolerance_used === 'number' ? data.tolerance_used.toExponential(2) : String(data.tolerance_used);
        } else {
            tolEl.textContent = '1e-12 (default)';
        }

        // Error estimate
        const errContainer = document.getElementById('error-estimate-container');
        if (data.error_estimate !== null && data.error_estimate !== undefined) {
            errContainer.classList.remove('hidden');
            const errEl = document.getElementById('error-estimate');
            errEl.textContent = typeof data.error_estimate === 'number' ? data.error_estimate.toExponential(3) : String(data.error_estimate);
        } else {
            errContainer.classList.add('hidden');
        }
    }

    // --- Render Comparison Results (C7) ---
    renderComparisonResults(data) {
        this.elements.comparisonResults.classList.remove('hidden');

        const np = data.numpy_result || {};
        const mp = data.mpmath_result || {};

        // NumPy column
        document.getElementById('np-value').textContent = np.value != null 
            ? (typeof np.value === 'number' ? np.value.toExponential(10) : String(np.value)) 
            : 'N/A';
        document.getElementById('np-family').textContent = np.family_used || 'N/A';
        document.getElementById('np-nodes').textContent = np.n_nodes != null ? np.n_nodes : 'N/A';
        document.getElementById('np-converged').textContent = np.converged ? '\u2713 Yes' : '\u2717 No';

        // mpmath column
        document.getElementById('mp-value').textContent = mp.value != null 
            ? (typeof mp.value === 'number' ? mp.value.toExponential(10) : String(mp.value)) 
            : 'N/A';
        document.getElementById('mp-family').textContent = mp.family_used || 'N/A';
        document.getElementById('mp-nodes').textContent = mp.n_nodes != null ? mp.n_nodes : 'N/A';
        document.getElementById('mp-converged').textContent = mp.converged ? '\u2713 Yes' : '\u2717 No';

        // Agreement metrics
        const digitsEl = document.getElementById('agreement-digits');
        digitsEl.textContent = data.agreement_digits != null ? String(data.agreement_digits) + ' significant digits' : 'N/A';

        const diffEl = document.getElementById('value-difference');
        if (data.value_difference != null && typeof data.value_difference === 'number') {
            diffEl.textContent = data.value_difference.toExponential(4);
        } else {
            diffEl.textContent = 'N/A';
        }

        // Recommendation badge
        const badge = document.getElementById('recommendation-badge');
        const rec = data.recommendation || '';
        if (rec === 'use_numpy') {
            badge.textContent = '\u2705 float64 is sufficient — NumPy results are reliable';
            badge.className = 'mb-4 px-3 py-2 rounded-lg text-sm font-medium inline-block bg-green-100 text-green-800 border border-green-300';
        } else if (rec === 'use_mpmath') {
            badge.textContent = '\u26A0\uFE0F mpmath provides better accuracy — consider using arbitrary precision';
            badge.className = 'mb-4 px-3 py-2 rounded-lg text-sm font-medium inline-block bg-orange-100 text-orange-800 border border-orange-300';
        } else if (rec === 'investigate') {
            badge.textContent = '\u26D4 Results differ significantly — investigate the integrand or increase node count';
            badge.className = 'mb-4 px-3 py-2 rounded-lg text-sm font-medium inline-block bg-red-100 text-red-800 border border-red-300';
        } else {
            badge.textContent = '';
            badge.className = 'mb-4 px-3 py-2 rounded-lg text-sm font-medium inline-block';
        }
    }

    // --- Render High-Precision Results (C8) ---
    renderHighPrecisionResults(data) {
        this.elements.integrationResults.classList.remove('hidden');
        
        const valueEl = document.getElementById('integral-value');
        if (data.value !== null && data.value !== undefined) {
            valueEl.textContent = typeof data.value === 'number' ? data.value.toExponential(14) : String(data.value);
            valueEl.className = 'mt-1 text-2xl font-bold text-orange-600';
        } else {
            valueEl.textContent = 'Divergent or undefined';
            valueEl.className = 'mt-1 text-2xl font-bold text-red-500';
        }

        document.getElementById('int-family').textContent = data.family_used;
        document.getElementById('int-nodes').textContent = data.n_nodes;
        document.getElementById('converged').textContent = data.converged ? '\u2713 Yes' : '\u2717 No';

        // Always mpmath for HP mode
        const mpmathEl = document.getElementById('mpmath-used');
        mpmathEl.textContent = 'Yes (high-precision mode)';
        mpmathEl.className = 'mt-1 text-orange-600 font-bold';

        const tolEl = document.getElementById('tolerance-used');
        if (data.tolerance_used !== null && data.tolerance_used !== undefined) {
            tolEl.textContent = typeof data.tolerance_used === 'number' ? data.tolerance_used.toExponential(2) : String(data.tolerance_used);
        } else {
            tolEl.textContent = '1e-20 (HP default)';
        }

        const errContainer = document.getElementById('error-estimate-container');
        if (data.error_estimate !== null && data.error_estimate !== undefined) {
            errContainer.classList.remove('hidden');
            const errEl = document.getElementById('error-estimate');
            errEl.textContent = typeof data.error_estimate === 'number' ? data.error_estimate.toExponential(4) : String(data.error_estimate);
        } else {
            errContainer.classList.add('hidden');
        }
    }

    // --- UI Helpers ---
    showLoading(show) {
        if (show) {
            this.elements.loading.classList.remove('hidden');
            this.elements.analyzeBtn.disabled = true;
            this.elements.integrateBtn.disabled = true;
            this.elements.compareBtn.disabled = true;
            this.elements.highPrecisionBtn.disabled = true;
        } else {
            this.elements.loading.classList.add('hidden');
            this.elements.analyzeBtn.disabled = false;
            this.elements.integrateBtn.disabled = false;
            this.elements.compareBtn.disabled = false;
            this.elements.highPrecisionBtn.disabled = false;
        }
    }

    showError(message) {
        this.elements.errorMessage.textContent = message;
        this.elements.errorDisplay.classList.remove('hidden');
    }

    hideError() {
        this.elements.errorDisplay.classList.add('hidden');
    }
}

// Initialize the application when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    window.app = new QuadratureApp();
});