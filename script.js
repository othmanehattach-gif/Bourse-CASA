// ===== SCRIPT.JS =====
const API_URL = 'http://localhost:3000/api';
const COMMISSION_ACHAT = 0.0099;
const COMMISSION_VENTE = 0.0099;
const TVA = 0.15;

let portfolioChart, pnlChart, topPositionsChart, gainsDistributionChart;

// Navigation
function showSection(sectionId) {
    document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    document.getElementById(sectionId).classList.add('active');
    document.querySelector(`[onclick="showSection('${sectionId}')"]`).classList.add('active');

    if (sectionId === 'analytics') {
        updateAnalytics();
    }
}

// === API INTEGRATION FUNCTIONS ===

// Load all positions
async function loadPositions() {
    try {
        const [openRes, closedRes] = await Promise.all([
            fetch(`${API_URL}/positions/open`),
            fetch(`${API_URL}/positions/closed`)
        ]);

        const openPositions = await openRes.json();
        const closedPositions = await closedRes.json();

        renderOpenPositions(openPositions);
        renderClosedPositions(closedPositions);
        updateDashboard();
    } catch (error) {
        console.error('Error loading data:', error);
    }
}

function renderOpenPositions(positions) {
    const tableBody = document.getElementById('openTableBody');
    tableBody.innerHTML = ''; // Clear existing (including initial empty row)

    if (positions.length === 0) {
        addOpenRow(); // Add one empty row if none exist
        return;
    }

    positions.forEach(pos => {
        const newRow = createOpenRowElement();
        // Populate inputs
        newRow.dataset.id = pos.unique_id; // Store DB ID
        const inputs = newRow.querySelectorAll('input');
        inputs[0].value = pos.symbol_name || pos.symbol;
        inputs[1].value = pos.purchase_price;
        inputs[2].value = pos.current_price;
        inputs[3].value = pos.quantity;

        // Populate calculated cells
        const cells = newRow.cells;
        cells[4].textContent = Number(pos.investment_amount).toFixed(2) + ' DH';
        cells[5].textContent = Number(pos.current_value).toFixed(2) + ' DH';
        cells[6].textContent = Number(pos.unrealized_pnl).toFixed(2) + ' DH';
        cells[7].textContent = Number(pos.unrealized_pnl_percent).toFixed(2) + '%';

        applyColor(cells[6], pos.unrealized_pnl);
        applyColor(cells[7], pos.unrealized_pnl);

        tableBody.appendChild(newRow);
    });
}

function renderClosedPositions(positions) {
    const tableBody = document.getElementById('closedTableBody');
    tableBody.innerHTML = '';

    if (positions.length === 0) {
        addClosedRow();
        return;
    }

    positions.forEach(pos => {
        const newRow = createClosedRowElement();
        newRow.dataset.id = pos.unique_id;
        const inputs = newRow.querySelectorAll('input');
        inputs[0].value = pos.symbol_name || pos.symbol;
        inputs[1].value = pos.purchase_price;
        inputs[2].value = pos.sale_price; // Note: SQL column is sale_price, JS was prixVente
        inputs[3].value = pos.quantity;

        const cells = newRow.cells;
        // Adjust indices dependent on HTML structure
        cells[4].textContent = Number(pos.total_cost).toFixed(2) + ' DH';
        cells[5].textContent = Number(pos.sale_proceeds).toFixed(2) + ' DH';
        cells[6].textContent = Number(pos.gross_profit).toFixed(2) + ' DH'; // PlusValueBrute
        cells[7].textContent = Number(pos.tax_amount).toFixed(2) + ' DH';
        cells[8].textContent = Number(pos.net_profit).toFixed(2) + ' DH';

        applyColor(cells[8], pos.net_profit);
        applyColor(cells[6], pos.gross_profit);

        tableBody.appendChild(newRow);
    });
}

function createOpenRowElement() {
    const tr = document.createElement('tr');
    tr.innerHTML = `
        <td><input type="text" placeholder="Action" onchange="calculateOpen(this)"></td>
        <td><input type="number" step="0.01" placeholder="0.00" onchange="calculateOpen(this)"></td>
        <td><input type="number" step="0.01" placeholder="0.00" onchange="calculateOpen(this)"></td>
        <td><input type="number" step="1" placeholder="0" onchange="calculateOpen(this)"></td>
        <td class="result">0.00 DH</td>
        <td class="result">0.00 DH</td>
        <td class="result">0.00 DH</td>
        <td class="result">0.00%</td>
        <td><button class="btn-delete" onclick="deleteRow(this, 'open')">🗑️</button></td>
    `;
    return tr;
}

function createClosedRowElement() {
    const tr = document.createElement('tr');
    tr.innerHTML = `
        <td><input type="text" placeholder="Action" onchange="calculateClosed(this)"></td>
        <td><input type="number" step="0.01" placeholder="0.00" onchange="calculateClosed(this)"></td>
        <td><input type="number" step="0.01" placeholder="0.00" onchange="calculateClosed(this)"></td>
        <td><input type="number" step="1" placeholder="0" onchange="calculateClosed(this)"></td>
        <td class="result">0.00 DH</td>
        <td class="result">0.00 DH</td>
        <td class="result">0.00 DH</td>
        <td class="result">0.00 DH</td>
        <td class="result">0.00 DH</td>
        <td><button class="btn-delete" onclick="deleteRow(this, 'closed')">🗑️</button></td>
    `;
    return tr;
}

// Calculate & Save Open Position
async function calculateOpen(element) {
    const row = element.closest('tr');
    const cells = row.cells;

    // UI Calculation
    const symbol = cells[0].querySelector('input').value;
    const prixAchat = parseFloat(cells[1].querySelector('input').value) || 0;
    const prixActuel = parseFloat(cells[2].querySelector('input').value) || 0;
    const quantite = parseFloat(cells[3].querySelector('input').value) || 0;

    const investissement = prixAchat * quantite * (1 + COMMISSION_ACHAT);
    const valeurActuelle = prixActuel * quantite * (1 - COMMISSION_VENTE);
    const plusValueBrute = valeurActuelle - investissement;
    const tva = plusValueBrute > 0 ? plusValueBrute * TVA : 0;
    const pnl = plusValueBrute - tva;
    const pnlPercent = investissement > 0 ? (pnl / investissement) * 100 : 0;

    cells[4].textContent = investissement.toFixed(2) + ' DH';
    cells[5].textContent = valeurActuelle.toFixed(2) + ' DH';
    cells[6].textContent = pnl.toFixed(2) + ' DH';
    cells[7].textContent = pnlPercent.toFixed(2) + '%';

    applyColor(cells[6], pnl);
    applyColor(cells[7], pnl);

    updateDashboard();

    // Database Sync
    if (symbol && prixAchat > 0 && quantite > 0) {
        const payload = {
            symbol,
            purchase_price: prixAchat,
            current_price: prixActuel,
            quantity: quantite
        };

        try {
            if (row.dataset.id) {
                // UPDATE
                await fetch(`${API_URL}/positions/open/${row.dataset.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
            } else {
                // CREATE
                const res = await fetch(`${API_URL}/positions/open`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                const data = await res.json();
                if (data.id) row.dataset.id = data.id; // Assign new ID
            }
        } catch (e) {
            console.error('Save failed', e);
        }
    }
}

// Calculate & Save Closed Position
async function calculateClosed(element) {
    const row = element.closest('tr');
    const cells = row.cells;

    const symbol = cells[0].querySelector('input').value;
    const prixAchat = parseFloat(cells[1].querySelector('input').value) || 0;
    const prixVente = parseFloat(cells[2].querySelector('input').value) || 0; // prixVente in JS, sale_price in DB
    const quantite = parseFloat(cells[3].querySelector('input').value) || 0;

    const coutAchat = prixAchat * quantite * (1 + COMMISSION_ACHAT);
    const produitVente = prixVente * quantite * (1 - COMMISSION_VENTE);
    const plusValueBrute = produitVente - coutAchat;
    const tva = plusValueBrute > 0 ? plusValueBrute * TVA : 0;
    const gainNet = plusValueBrute - tva;

    cells[4].textContent = coutAchat.toFixed(2) + ' DH';
    cells[5].textContent = produitVente.toFixed(2) + ' DH';
    cells[6].textContent = plusValueBrute.toFixed(2) + ' DH';
    cells[7].textContent = tva.toFixed(2) + ' DH';
    cells[8].textContent = gainNet.toFixed(2) + ' DH';

    applyColor(cells[8], gainNet);
    applyColor(cells[6], plusValueBrute);

    updateDashboard();

    // Database Sync (Only CREATE for closed usually, but let's allow "edit" if we have ID)
    if (symbol && prixAchat > 0 && prixVente > 0 && quantite > 0) {
        const payload = {
            symbol,
            purchase_price: prixAchat,
            sale_price: prixVente,
            quantity: quantite
        };

        try {
            if (row.dataset.id) {
                // Update implementation omitted in server.js but ideally would be there.
                // For now, let's assume valid standard flow and only POST on new.
                // If we want to support update closed positions, we need that endpoint.
                // Assuming creation for now.
                console.log('Update closed position not fully implemented on server, skipping PUT');
            } else {
                const res = await fetch(`${API_URL}/positions/closed`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                const data = await res.json();
                if (data.id) row.dataset.id = data.id;
            }
        } catch (e) {
            console.error('Save failed', e);
        }
    }
}

// Add Rows (UI Only)
function addOpenRow() {
    const tableBody = document.getElementById('openTableBody');
    tableBody.appendChild(createOpenRowElement());
}

function addClosedRow() {
    const tableBody = document.getElementById('closedTableBody');
    tableBody.appendChild(createClosedRowElement());
}

// Delete Row
async function deleteRow(button, type) {
    if (!confirm('Voulez-vous vraiment supprimer cette position ?')) return;

    const row = button.closest('tr');
    const id = row.dataset.id;

    // Remove from UI
    row.remove();
    updateDashboard();

    // Remove from DB
    if (id) {
        try {
            await fetch(`${API_URL}/positions/${type}/${id}`, { method: 'DELETE' });
        } catch (e) {
            console.error('Delete failed', e);
        }
    }
}

function applyColor(element, value) {
    element.className = value >= 0 ? 'result positive' : 'result negative';
}

// Update Dashboard (Calculations based on DOM)
function updateDashboard() {
    const openRows = document.getElementById('openTableBody').rows;
    const closedRows = document.getElementById('closedTableBody').rows;

    let openCount = 0, openInvest = 0, openValue = 0, openPNL = 0;
    let closedCount = 0, closedInvest = 0, closedSale = 0, closedNet = 0;

    // Open positions
    for (let row of openRows) {
        const cells = row.cells;
        const prixAchat = parseFloat(cells[1].querySelector('input').value) || 0;
        const quantite = parseFloat(cells[3].querySelector('input').value) || 0;

        if (prixAchat > 0 && quantite > 0) {
            openCount++;
            openInvest += parseFloat(cells[4].textContent) || 0;
            openValue += parseFloat(cells[5].textContent) || 0;
            openPNL += parseFloat(cells[6].textContent) || 0;
        }
    }

    // Closed positions
    for (let row of closedRows) {
        const cells = row.cells;
        const prixAchat = parseFloat(cells[1].querySelector('input').value) || 0;
        const quantite = parseFloat(cells[3].querySelector('input').value) || 0;

        if (prixAchat > 0 && quantite > 0) {
            closedCount++;
            closedInvest += parseFloat(cells[4].textContent) || 0;
            closedSale += parseFloat(cells[5].textContent) || 0;
            closedNet += parseFloat(cells[8].textContent) || 0;
        }
    }

    const totalInvest = openInvest + closedInvest;
    const totalValue = openValue + closedSale;
    const totalPNL = openPNL + closedNet;
    const totalPerf = totalInvest > 0 ? (totalPNL / totalInvest) * 100 : 0;

    // Update dashboard stats
    document.getElementById('dash-total-invest').textContent = totalInvest.toFixed(2) + ' DH';
    document.getElementById('dash-current-value').textContent = totalValue.toFixed(2) + ' DH';

    const pnlElement = document.getElementById('dash-total-pnl');
    pnlElement.textContent = totalPNL.toFixed(2) + ' DH';
    pnlElement.className = totalPNL >= 0 ? 'stat-value positive' : 'stat-value negative';

    const perfElement = document.getElementById('dash-performance');
    perfElement.textContent = totalPerf.toFixed(2) + '%';
    perfElement.className = totalPerf >= 0 ? 'stat-value positive' : 'stat-value negative';

    // Quick summary
    document.getElementById('dash-open-count').textContent = openCount;
    document.getElementById('dash-open-invest').textContent = openInvest.toFixed(2) + ' DH';
    document.getElementById('dash-open-pnl').textContent = openPNL.toFixed(2) + ' DH';

    document.getElementById('dash-closed-count').textContent = closedCount;
    document.getElementById('dash-closed-invest').textContent = closedInvest.toFixed(2) + ' DH';
    document.getElementById('dash-closed-pnl').textContent = closedNet.toFixed(2) + ' DH';

    updateCharts(openInvest, openValue, openPNL, closedNet);
}

// Update Charts (Kept same logic)
function updateCharts(openInvest, openValue, openPNL, closedPNL) {
    const portfolioCtx = document.getElementById('portfolioChart');
    if (portfolioCtx) {
        if (portfolioChart) portfolioChart.destroy();
        portfolioChart = new Chart(portfolioCtx, {
            type: 'doughnut',
            data: {
                labels: ['Positions Ouvertes', 'Cash Réalisé'],
                datasets: [{
                    data: [openValue, Math.max(0, closedPNL)],
                    backgroundColor: ['#3b82f6', '#10b981'],
                    borderWidth: 0
                }]
            },
            options: { responsive: true, maintainAspectRatio: true, plugins: { legend: { position: 'bottom' } } }
        });
    }

    const pnlCtx = document.getElementById('pnlChart');
    if (pnlCtx) {
        if (pnlChart) pnlChart.destroy();
        pnlChart = new Chart(pnlCtx, {
            type: 'bar',
            data: {
                labels: ['PNL Non Réalisé', 'PNL Réalisé'],
                datasets: [{
                    label: 'Montant (DH)',
                    data: [openPNL, closedPNL],
                    backgroundColor: [openPNL >= 0 ? '#10b981' : '#ef4444', closedPNL >= 0 ? '#10b981' : '#ef4444'],
                    borderRadius: 8
                }]
            },
            options: { responsive: true, maintainAspectRatio: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }
        });
    }
}

// Analytics (Original Logic)
function updateAnalytics() {
    const closedRows = document.getElementById('closedTableBody').rows;
    const openRows = document.getElementById('openTableBody').rows;

    let wins = 0, losses = 0, totalWins = 0, totalLosses = 0;
    let maxWin = 0, maxLoss = 0;
    const topPositions = [];

    // Closed positions stats
    for (let row of closedRows) {
        const cells = row.cells;
        const prixAchat = parseFloat(cells[1].querySelector('input').value) || 0;
        const quantite = parseFloat(cells[3].querySelector('input').value) || 0;

        if (prixAchat > 0 && quantite > 0) {
            const gainNet = parseFloat(cells[8].textContent) || 0;
            if (gainNet > 0) {
                wins++;
                totalWins += gainNet;
                maxWin = Math.max(maxWin, gainNet);
            } else if (gainNet < 0) {
                losses++;
                totalLosses += Math.abs(gainNet);
                maxLoss = Math.min(maxLoss, gainNet);
            }
        }
    }

    // Top positions by value
    for (let row of openRows) {
        const cells = row.cells;
        const action = cells[0].querySelector('input').value;
        const prixAchat = parseFloat(cells[1].querySelector('input').value) || 0;
        const quantite = parseFloat(cells[3].querySelector('input').value) || 0;

        if (prixAchat > 0 && quantite > 0 && action) {
            const value = parseFloat(cells[5].textContent) || 0;
            topPositions.push({ action, value });
        }
    }

    topPositions.sort((a, b) => b.value - a.value);
    const top5 = topPositions.slice(0, 5);

    const totalTrades = wins + losses;
    const winRate = totalTrades > 0 ? (wins / totalTrades) * 100 : 0;
    const avgWin = wins > 0 ? totalWins / wins : 0;
    const avgLoss = losses > 0 ? totalLosses / losses : 0;

    document.getElementById('win-rate').textContent = winRate.toFixed(1) + '%';
    document.getElementById('avg-win').textContent = avgWin.toFixed(2) + ' DH';
    document.getElementById('avg-loss').textContent = avgLoss.toFixed(2) + ' DH';
    document.getElementById('max-win').textContent = maxWin.toFixed(2) + ' DH';
    document.getElementById('max-loss').textContent = maxLoss.toFixed(2) + ' DH';

    // Top Positions Chart
    const topPosCtx = document.getElementById('topPositionsChart');
    if (topPosCtx) {
        if (topPositionsChart) topPositionsChart.destroy();
        topPositionsChart = new Chart(topPosCtx, {
            type: 'bar',
            data: {
                labels: top5.map(p => p.action),
                datasets: [{
                    label: 'Valeur (DH)',
                    data: top5.map(p => p.value),
                    backgroundColor: '#3b82f6',
                    borderRadius: 8
                }]
            },
            options: { indexAxis: 'y', responsive: true, maintainAspectRatio: true, plugins: { legend: { display: false } } }
        });
    }

    // Gains Distribution Chart
    const gainsCtx = document.getElementById('gainsDistributionChart');
    if (gainsCtx) {
        if (gainsDistributionChart) gainsDistributionChart.destroy();
        gainsDistributionChart = new Chart(gainsCtx, {
            type: 'pie',
            data: {
                labels: ['Gains', 'Pertes'],
                datasets: [{
                    data: [wins, losses],
                    backgroundColor: ['#10b981', '#ef4444'],
                    borderWidth: 0
                }]
            },
            options: { responsive: true, maintainAspectRatio: true, plugins: { legend: { position: 'bottom' } } }
        });
    }
}

// Export to CSV
function exportToCSV() {
    let csv = 'POSITIONS OUVERTES\n';
    csv += 'Action,Prix achat,Prix actuel,Quantité,Investissement,Valeur actuelle,PNL,PNL %\n';

    const openRows = document.getElementById('openTableBody').rows;
    for (let row of openRows) {
        const cells = row.cells;
        const action = cells[0].querySelector('input').value;
        const prixAchat = cells[1].querySelector('input').value;

        if (prixAchat) {
            csv += `${action},${prixAchat},${cells[2].querySelector('input').value},${cells[3].querySelector('input').value},`;
            csv += `${cells[4].textContent.replace(' DH', '')},${cells[5].textContent.replace(' DH', '')},`;
            csv += `${cells[6].textContent.replace(' DH', '')},${cells[7].textContent}\n`;
        }
    }

    csv += '\nPOSITIONS FERMÉES\n';
    csv += 'Action,Prix achat,Prix vente,Quantité,Coût achat,Produit vente,Plus-value,TVA,Gain net\n';

    const closedRows = document.getElementById('closedTableBody').rows;
    for (let row of closedRows) {
        const cells = row.cells;
        const action = cells[0].querySelector('input').value;
        const prixAchat = cells[1].querySelector('input').value;

        if (prixAchat) {
            csv += `${action},${prixAchat},${cells[2].querySelector('input').value},${cells[3].querySelector('input').value},`;
            csv += `${cells[4].textContent.replace(' DH', '')},${cells[5].textContent.replace(' DH', '')},`;
            csv += `${cells[6].textContent.replace(' DH', '')},${cells[7].textContent.replace(' DH', '')},`;
            csv += `${cells[8].textContent.replace(' DH', '')}\n`;
        }
    }

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'portfolio_' + new Date().toISOString().split('T')[0] + '.csv';
    link.click();
}

// Initialize on load
window.addEventListener('load', () => {
    loadPositions();
});
