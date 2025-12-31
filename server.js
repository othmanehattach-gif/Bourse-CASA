const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const bodyParser = require('body-parser');

const app = express();
const port = 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static('./')); // Serve static files from current directory

// Database Connection
// NOTE: Please configure your database credentials here
const db = mysql.createConnection({
    host: 'localhost',
    user: 'root',      // CHANGE THIS if your MySQL user is different
    password: '',      // CHANGE THIS if you have a password
    database: 'portfolio_db', // Ensure this database exists or change the name
    multipleStatements: true
});

db.connect((err) => {
    if (err) {
        console.error('Error connecting to MySQL:', err);
        console.log('Ensure MySQL is running and database "portfolio_db" exists.');
        return;
    }
    console.log('Connected to MySQL database.');
});

// === API ENDPOINTS ===

// Get all open positions
app.get('/api/positions/open', (req, res) => {
    const sql = `
    SELECT op.*, op.id as unique_id, s.symbol 
    FROM open_positions op 
    JOIN symbols s ON op.symbol_id = s.id 
    WHERE op.user_id = 1`; // Assuming single user ID 1 for demo

    db.query(sql, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// Get all closed positions
app.get('/api/positions/closed', (req, res) => {
    const sql = `
      SELECT cp.*, cp.id as unique_id, s.symbol 
      FROM closed_positions cp 
      JOIN symbols s ON cp.symbol_id = s.id 
      WHERE cp.user_id = 1`; // Assuming single user ID 1 for demo

    db.query(sql, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// Add Open Position
app.post('/api/positions/open', (req, res) => {
    const { symbol, purchase_price, current_price, quantity } = req.body;
    const userId = 1; // Default user

    // First find or create symbol
    const findSymbolSql = "SELECT id FROM symbols WHERE symbol = ?";
    db.query(findSymbolSql, [symbol], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });

        let symbolId;
        if (results.length > 0) {
            symbolId = results[0].id;
            insertPosition(symbolId);
        } else {
            const createSymbolSql = "INSERT INTO symbols (symbol, name, market) VALUES (?, ?, 'Casablanca')";
            db.query(createSymbolSql, [symbol, symbol], (err, result) => {
                if (err) return res.status(500).json({ error: err.message });
                symbolId = result.insertId;
                insertPosition(symbolId);
            });
        }

        function insertPosition(id) {
            const insertSql = `
                INSERT INTO open_positions 
                (user_id, symbol_id, symbol_name, purchase_price, current_price, quantity, purchase_date, investment_amount, current_value, unrealized_pnl, unrealized_pnl_percent) 
                VALUES (?, ?, ?, ?, ?, ?, NOW(), 0, 0, 0, 0)`; // Trigger will handle calcs

            db.query(insertSql, [userId, id, symbol, purchase_price, current_price, quantity], (err, result) => {
                if (err) return res.status(500).json({ error: err.message });
                res.json({ message: 'Position added', id: result.insertId });
            });
        }
    });
});

// Add Closed Position (Move from Open to Closed typically, or direct add)
// For this simple app, we'll allow direct adding to 'closed' for the "Positions Fermées" table logic
app.post('/api/positions/closed', (req, res) => {
    const { symbol, purchase_price, sale_price, quantity } = req.body;
    const userId = 1;

    // First find or create symbol (reusing logic, could be function)
    const findSymbolSql = "SELECT id FROM symbols WHERE symbol = ?";
    db.query(findSymbolSql, [symbol], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });

        let symbolId;
        if (results.length > 0) {
            symbolId = results[0].id;
            insertClosedPosition(symbolId);
        } else {
            const createSymbolSql = "INSERT INTO symbols (symbol, name, market) VALUES (?, ?, 'Casablanca')";
            db.query(createSymbolSql, [symbol, symbol], (err, result) => {
                if (err) return res.status(500).json({ error: err.message });
                symbolId = result.insertId;
                insertClosedPosition(symbolId);
            });
        }

        function insertClosedPosition(id) {
            const insertSql = `
                INSERT INTO closed_positions 
                (user_id, symbol_id, symbol_name, purchase_price, sale_price, quantity, purchase_date, sale_date, total_cost, sale_proceeds, gross_profit, tax_amount, net_profit, holding_days) 
                VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW(), 0, 0, 0, 0, 0, 1)`;
            // Note: The SQL Trigger approach in DATABASE.SQL might need a corresponding trigger for closed_positions or we rely on the procedure. 
            // The provided DATABASE.SQL has a PROCEDURE 'calculate_closed_position_profit' but NOT a trigger for closed_positions insert.
            // We should call the logic here or add the trigger. For simplicity, we will calculate in JS or SQL query.
            // Actually, let's update the SQL insert to calculate values since there is no trigger in the provided SQL for closed positions.

            // Calculating manually to match JS logic:
            const COMMISSION = 0.0099;
            const TVA = 0.15;
            const cost = purchase_price * quantity * (1 + COMMISSION);
            const proceeds = sale_price * quantity * (1 - COMMISSION);
            const gross = proceeds - cost;
            const tax = gross > 0 ? gross * TVA : 0;
            const net = gross - tax;

            const finalInsertSql = `
                INSERT INTO closed_positions 
                (user_id, symbol_id, symbol_name, purchase_price, sale_price, quantity, purchase_date, sale_date, total_cost, sale_proceeds, gross_profit, tax_amount, net_profit, holding_days) 
                VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW(), ?, ?, ?, ?, ?, 1)`;

            db.query(finalInsertSql, [userId, id, symbol, purchase_price, sale_price, quantity, cost, proceeds, gross, tax, net], (err, result) => {
                if (err) return res.status(500).json({ error: err.message });
                res.json({ message: 'Closed position added', id: result.insertId });
            });
        }
    });
});

// Delete Position
app.delete('/api/positions/:type/:id', (req, res) => {
    const { type, id } = req.params;
    const table = type === 'open' ? 'open_positions' : 'closed_positions';

    const sql = `DELETE FROM ${table} WHERE id = ?`;
    db.query(sql, [id], (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Deleted' });
    });
});

// Update Open Position (e.g. from table inputs)
app.put('/api/positions/open/:id', (req, res) => {
    const { id } = req.params;
    const { purchase_price, current_price, quantity } = req.body;

    // We update fields and rely on the DB trigger to updates calculations?
    // The trigger is BEFORE INSERT. We might need a BEFORE UPDATE trigger or just calculate here.
    // The provided SQL only has BEFORE INSERT trigger.
    // We will calculate here to be safe.

    const COMMISSION = 0.0099;
    const TVA = 0.15;
    const invest = purchase_price * quantity * (1 + COMMISSION);
    const value = current_price * quantity * (1 - COMMISSION);
    const gross = value - invest;
    const tax = gross > 0 ? gross * TVA : 0;
    const pnl = gross - tax;
    const pnlPercent = invest > 0 ? (pnl / invest) * 100 : 0;

    const sql = `
        UPDATE open_positions 
        SET purchase_price = ?, current_price = ?, quantity = ?, 
            investment_amount = ?, current_value = ?, unrealized_pnl = ?, unrealized_pnl_percent = ?
        WHERE id = ?`;

    db.query(sql, [purchase_price, current_price, quantity, invest, value, pnl, pnlPercent, id], (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Updated' });
    });
});

app.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
});
