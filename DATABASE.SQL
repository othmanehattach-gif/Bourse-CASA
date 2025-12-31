-- ===== DATABASE.SQL =====
-- Schéma de base de données pour Portfolio Trading Pro

-- Table des utilisateurs
CREATE TABLE users (
    id INT PRIMARY KEY AUTO_INCREMENT,
    username VARCHAR(50) UNIQUE NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- Table des actions/symboles
CREATE TABLE symbols (
    id INT PRIMARY KEY AUTO_INCREMENT,
    symbol VARCHAR(10) UNIQUE NOT NULL,
    name VARCHAR(100) NOT NULL,
    market VARCHAR(50),
    currency VARCHAR(3) DEFAULT 'MAD',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Table des positions ouvertes
CREATE TABLE open_positions (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT NOT NULL,
    symbol_id INT NOT NULL,
    symbol_name VARCHAR(100) NOT NULL,
    purchase_price DECIMAL(10, 2) NOT NULL,
    current_price DECIMAL(10, 2) NOT NULL,
    quantity INT NOT NULL,
    purchase_date DATE NOT NULL,
    investment_amount DECIMAL(12, 2) NOT NULL,
    current_value DECIMAL(12, 2) NOT NULL,
    unrealized_pnl DECIMAL(12, 2) NOT NULL,
    unrealized_pnl_percent DECIMAL(8, 4) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (symbol_id) REFERENCES symbols(id) ON DELETE CASCADE,
    INDEX idx_user_id (user_id),
    INDEX idx_symbol_id (symbol_id)
);

-- Table des positions fermées
CREATE TABLE closed_positions (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT NOT NULL,
    symbol_id INT NOT NULL,
    symbol_name VARCHAR(100) NOT NULL,
    purchase_price DECIMAL(10, 2) NOT NULL,
    sale_price DECIMAL(10, 2) NOT NULL,
    quantity INT NOT NULL,
    purchase_date DATE NOT NULL,
    sale_date DATE NOT NULL,
    total_cost DECIMAL(12, 2) NOT NULL,
    sale_proceeds DECIMAL(12, 2) NOT NULL,
    gross_profit DECIMAL(12, 2) NOT NULL,
    tax_amount DECIMAL(12, 2) NOT NULL,
    net_profit DECIMAL(12, 2) NOT NULL,
    holding_days INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (symbol_id) REFERENCES symbols(id) ON DELETE CASCADE,
    INDEX idx_user_id (user_id),
    INDEX idx_symbol_id (symbol_id),
    INDEX idx_sale_date (sale_date)
);

-- Table des paramètres de trading
CREATE TABLE trading_settings (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT NOT NULL,
    buy_commission_rate DECIMAL(5, 4) DEFAULT 0.0099,
    sell_commission_rate DECIMAL(5, 4) DEFAULT 0.0099,
    capital_gains_tax_rate DECIMAL(5, 4) DEFAULT 0.15,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY unique_user_settings (user_id)
);

-- Table d'historique des prix
CREATE TABLE price_history (
    id INT PRIMARY KEY AUTO_INCREMENT,
    symbol_id INT NOT NULL,
    price DECIMAL(10, 2) NOT NULL,
    volume BIGINT,
    date DATE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (symbol_id) REFERENCES symbols(id) ON DELETE CASCADE,
    INDEX idx_symbol_date (symbol_id, date),
    UNIQUE KEY unique_symbol_date (symbol_id, date)
);

-- Table des alertes de prix
CREATE TABLE price_alerts (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT NOT NULL,
    symbol_id INT NOT NULL,
    alert_price DECIMAL(10, 2) NOT NULL,
    alert_type ENUM('above', 'below') NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    triggered_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (symbol_id) REFERENCES symbols(id) ON DELETE CASCADE,
    INDEX idx_user_active (user_id, is_active)
);

-- Vue pour le résumé du portefeuille
CREATE VIEW portfolio_summary AS
SELECT 
    u.id as user_id,
    u.username,
    COUNT(DISTINCT op.id) as open_positions_count,
    COALESCE(SUM(op.investment_amount), 0) as total_open_investment,
    COALESCE(SUM(op.current_value), 0) as total_open_value,
    COALESCE(SUM(op.unrealized_pnl), 0) as total_unrealized_pnl,
    COUNT(DISTINCT cp.id) as closed_positions_count,
    COALESCE(SUM(cp.total_cost), 0) as total_closed_investment,
    COALESCE(SUM(cp.sale_proceeds), 0) as total_closed_proceeds,
    COALESCE(SUM(cp.net_profit), 0) as total_realized_pnl,
    COALESCE(SUM(op.investment_amount), 0) + COALESCE(SUM(cp.total_cost), 0) as total_investment,
    COALESCE(SUM(op.current_value), 0) + COALESCE(SUM(cp.sale_proceeds), 0) as total_portfolio_value,
    COALESCE(SUM(op.unrealized_pnl), 0) + COALESCE(SUM(cp.net_profit), 0) as total_pnl
FROM users u
LEFT JOIN open_positions op ON u.id = op.user_id
LEFT JOIN closed_positions cp ON u.id = cp.user_id
GROUP BY u.id, u.username;

-- Vue pour les statistiques de trading
CREATE VIEW trading_statistics AS
SELECT 
    user_id,
    COUNT(*) as total_trades,
    SUM(CASE WHEN net_profit > 0 THEN 1 ELSE 0 END) as winning_trades,
    SUM(CASE WHEN net_profit < 0 THEN 1 ELSE 0 END) as losing_trades,
    SUM(CASE WHEN net_profit > 0 THEN net_profit ELSE 0 END) as total_wins,
    SUM(CASE WHEN net_profit < 0 THEN ABS(net_profit) ELSE 0 END) as total_losses,
    AVG(CASE WHEN net_profit > 0 THEN net_profit ELSE NULL END) as avg_win,
    AVG(CASE WHEN net_profit < 0 THEN ABS(net_profit) ELSE NULL END) as avg_loss,
    MAX(net_profit) as max_win,
    MIN(net_profit) as max_loss,
    AVG(holding_days) as avg_holding_days,
    ROUND((SUM(CASE WHEN net_profit > 0 THEN 1 ELSE 0 END) * 100.0 / COUNT(*)), 2) as win_rate
FROM closed_positions
GROUP BY user_id;

-- Procédure stockée pour calculer le PNL d'une position ouverte
DELIMITER //
CREATE PROCEDURE calculate_open_position_pnl(
    IN p_purchase_price DECIMAL(10,2),
    IN p_current_price DECIMAL(10,2),
    IN p_quantity INT,
    IN p_buy_commission DECIMAL(5,4),
    IN p_sell_commission DECIMAL(5,4),
    IN p_tax_rate DECIMAL(5,4),
    OUT p_investment DECIMAL(12,2),
    OUT p_current_value DECIMAL(12,2),
    OUT p_pnl DECIMAL(12,2),
    OUT p_pnl_percent DECIMAL(8,4)
)
BEGIN
    DECLARE v_gross_profit DECIMAL(12,2);
    DECLARE v_tax DECIMAL(12,2);
    
    SET p_investment = p_purchase_price * p_quantity * (1 + p_buy_commission);
    SET p_current_value = p_current_price * p_quantity * (1 - p_sell_commission);
    SET v_gross_profit = p_current_value - p_investment;
    SET v_tax = IF(v_gross_profit > 0, v_gross_profit * p_tax_rate, 0);
    SET p_pnl = v_gross_profit - v_tax;
    SET p_pnl_percent = IF(p_investment > 0, (p_pnl / p_investment) * 100, 0);
END //
DELIMITER ;

-- Procédure stockée pour calculer le gain net d'une position fermée
DELIMITER //
CREATE PROCEDURE calculate_closed_position_profit(
    IN p_purchase_price DECIMAL(10,2),
    IN p_sale_price DECIMAL(10,2),
    IN p_quantity INT,
    IN p_buy_commission DECIMAL(5,4),
    IN p_sell_commission DECIMAL(5,4),
    IN p_tax_rate DECIMAL(5,4),
    OUT p_total_cost DECIMAL(12,2),
    OUT p_sale_proceeds DECIMAL(12,2),
    OUT p_gross_profit DECIMAL(12,2),
    OUT p_tax DECIMAL(12,2),
    OUT p_net_profit DECIMAL(12,2)
)
BEGIN
    SET p_total_cost = p_purchase_price * p_quantity * (1 + p_buy_commission);
    SET p_sale_proceeds = p_sale_price * p_quantity * (1 - p_sell_commission);
    SET p_gross_profit = p_sale_proceeds - p_total_cost;
    SET p_tax = IF(p_gross_profit > 0, p_gross_profit * p_tax_rate, 0);
    SET p_net_profit = p_gross_profit - p_tax;
END //
DELIMITER ;

-- Trigger pour mettre à jour automatiquement les calculs lors de l'insertion
DELIMITER //
CREATE TRIGGER before_insert_open_position
BEFORE INSERT ON open_positions
FOR EACH ROW
BEGIN
    DECLARE v_buy_commission DECIMAL(5,4);
    DECLARE v_sell_commission DECIMAL(5,4);
    DECLARE v_tax_rate DECIMAL(5,4);
    
    SELECT buy_commission_rate, sell_commission_rate, capital_gains_tax_rate
    INTO v_buy_commission, v_sell_commission, v_tax_rate
    FROM trading_settings
    WHERE user_id = NEW.user_id
    LIMIT 1;
    
    CALL calculate_open_position_pnl(
        NEW.purchase_price,
        NEW.current_price,
        NEW.quantity,
        v_buy_commission,
        v_sell_commission,
        v_tax_rate,
        NEW.investment_amount,
        NEW.current_value,
        NEW.unrealized_pnl,
        NEW.unrealized_pnl_percent
    );
END //
DELIMITER ;

-- Index pour optimiser les performances
CREATE INDEX idx_open_positions_user_updated ON open_positions(user_id, updated_at DESC);
CREATE INDEX idx_closed_positions_user_date ON closed_positions(user_id, sale_date DESC);
CREATE INDEX idx_price_history_symbol_date ON price_history(symbol_id, date DESC);

-- Données d'exemple pour testing
INSERT INTO users (username, email, password_hash) VALUES
('demo_user', 'demo@portfolio.com', '$2y$10$demohashedpassword');

INSERT INTO symbols (symbol, name, market) VALUES
('ATW', 'Attijariwafa Bank', 'Casablanca'),
('IAM', 'Maroc Telecom', 'Casablanca'),
('BCP', 'Banque Centrale Populaire', 'Casablanca'),
('CIH', 'CIH Bank', 'Casablanca'),
('LAB', 'Laboratoires', 'Casablanca');

INSERT INTO trading_settings (user_id, buy_commission_rate, sell_commission_rate, capital_gains_tax_rate)
SELECT id, 0.0099, 0.0099, 0.15 FROM users WHERE username = 'demo_user';