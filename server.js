// ============================================
// CATCH POS API Server
// ============================================

require('dotenv').config();
const express = require('express');
const mysql = require('mysql2/promise');
const crypto = require('crypto');
const cors = require('cors');
const fs = require('fs').promises;
const path = require('path');

const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// إعدادات قاعدة البيانات
const dbConfig = {
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'catchpos_management'
};

// ============================================
// Helper Functions
// ============================================

// إنشاء اتصال بقاعدة البيانات
async function getConnection() {
    return await mysql.createConnection(dbConfig);
}

// التحقق من صحة الرخصة
async function validateLicense(licenseKey) {
    const connection = await getConnection();
    try {
        const [licenses] = await connection.execute(
            `SELECT l.*, c.client_id, c.status as client_status 
             FROM licenses l 
             LEFT JOIN clients c ON l.client_id = c.client_id 
             WHERE l.license_key = ? AND l.status = 'active'`,
            [licenseKey]
        );
        
        if (licenses.length === 0) {
            return { valid: false, message: 'الترخيص غير موجود' };
        }
        
        const license = licenses[0];
        const now = new Date();
        
        // التحقق من انتهاء الصلاحية
        if (license.expires_at && license.type !== 'lifetime') {
            const expiresAt = new Date(license.expires_at);
            if (expiresAt < now) {
                await connection.execute(
                    'UPDATE licenses SET status = ? WHERE license_key = ?',
                    ['expired', licenseKey]
                );
                return { valid: false, message: 'الترخيص منتهي الصلاحية' };
            }
        }
        
        return { valid: true, license };
    } finally {
        await connection.end();
    }
}

// ============================================
// API Routes
// ============================================

// الصفحة الرئيسية
app.get('/', (req, res) => {
    res.json({
        message: 'CATCH POS API Server',
        version: '1.0.0',
        endpoints: {
            activate: 'POST /api/activate',
            verify: 'GET /api/verify/:license_key',
            health: 'GET /api/health'
        }
    });
});

// فحص حالة السيرفر
app.get('/api/health', async (req, res) => {
    try {
        const connection = await getConnection();
        await connection.execute('SELECT 1');
        await connection.end();
        
        res.json({
            status: 'healthy',
            database: 'connected',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        res.status(500).json({
            status: 'unhealthy',
            database: 'disconnected',
            error: error.message
        });
    }
});

// ============================================
// 1. تفعيل الرخصة
// ============================================
app.post('/api/activate', async (req, res) => {
    try {
        const { license_key, client_name, contact_email, hardware_id } = req.body;
        
        if (!license_key) {
            return res.status(400).json({
                success: false,
                message: 'كود الترخيص مطلوب'
            });
        }
        
        // التحقق من صحة الرخصة
        const validation = await validateLicense(license_key);
        
        if (!validation.valid) {
            return res.status(400).json({
                success: false,
                message: validation.message
            });
        }
        
        const license = validation.license;
        
        // التحقق إذا كانت الرخصة مستخدمة
        if (license.client_id) {
            return res.status(400).json({
                success: false,
                message: 'الترخيص مستخدم بالفعل'
            });
        }
        
        // إنشاء client_id فريد
        const client_id = `CLIENT_${Date.now()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        
        // إنشاء قاعدة بيانات للعميل
        await createClientDatabase(client_id);
        
        // حفظ بيانات العميل
        const connection = await getConnection();
        await connection.execute(
            `INSERT INTO clients (client_id, client_name, contact_email, license_key, hardware_id, created_at, status) 
             VALUES (?, ?, ?, ?, ?, NOW(), 'active')`,
            [client_id, client_name || 'عميل', contact_email || '', license_key, hardware_id || '']
        );
        
        // تحديث حالة الرخصة
        await connection.execute(
            'UPDATE licenses SET client_id = ?, activated_at = NOW() WHERE license_key = ?',
            [client_id, license_key]
        );
        
        await connection.end();
        
        // تحليل الميزات
        const features = license.features ? JSON.parse(license.features) : ['pos', 'reports'];
        
        res.json({
            success: true,
            client_id: client_id,
            license: {
                type: license.type,
                expires_at: license.expires_at,
                features: features
            },
            api_url: `${req.protocol}://${req.get('host')}/api/client/${client_id}`
        });
        
    } catch (error) {
        console.error('Activation error:', error);
        res.status(500).json({
            success: false,
            message: 'خطأ في التفعيل: ' + error.message
        });
    }
});

// ============================================
// 2. التحقق من الرخصة
// ============================================
app.get('/api/verify/:license_key', async (req, res) => {
    try {
        const { license_key } = req.params;
        
        const validation = await validateLicense(license_key);
        
        if (!validation.valid) {
            return res.json({
                valid: false,
                message: validation.message
            });
        }
        
        const license = validation.license;
        const now = new Date();
        const expiresAt = license.expires_at ? new Date(license.expires_at) : null;
        
        let daysLeft = null;
        if (expiresAt && license.type !== 'lifetime') {
            daysLeft = Math.ceil((expiresAt - now) / (1000 * 60 * 60 * 24));
            if (daysLeft < 0) daysLeft = 0;
        }
        
        const features = license.features ? JSON.parse(license.features) : ['pos', 'reports'];
        
        res.json({
            valid: true,
            license: {
                type: license.type,
                expires_at: license.expires_at,
                days_left: daysLeft,
                features: features,
                client_id: license.client_id
            }
        });
        
    } catch (error) {
        console.error('Verification error:', error);
        res.status(500).json({
            valid: false,
            message: 'خطأ في التحقق: ' + error.message
        });
    }
});

// ============================================
// 3. إنشاء قاعدة بيانات للعميل
// ============================================
async function createClientDatabase(clientId) {
    const connection = await mysql.createConnection({
        host: dbConfig.host,
        user: dbConfig.user,
        password: dbConfig.password
    });
    
    try {
        // إنشاء قاعدة البيانات
        await connection.execute(`CREATE DATABASE IF NOT EXISTS \`${clientId}\``);
        
        // استخدام قاعدة البيانات الجديدة
        await connection.execute(`USE \`${clientId}\``);
        
        // إنشاء الجداول الأساسية
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS products (
                id INT PRIMARY KEY AUTO_INCREMENT,
                name VARCHAR(255) NOT NULL,
                barcode VARCHAR(100),
                price DECIMAL(10,2) DEFAULT 0,
                cost DECIMAL(10,2) DEFAULT 0,
                stock INT DEFAULT 0,
                category VARCHAR(100),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_barcode (barcode)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
        
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS sales (
                id INT PRIMARY KEY AUTO_INCREMENT,
                invoice_number VARCHAR(100) UNIQUE,
                customer VARCHAR(255),
                amount DECIMAL(10,2) NOT NULL,
                payment_method VARCHAR(50),
                items TEXT,
                date DATE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_invoice (invoice_number),
                INDEX idx_date (date)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
        
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS customers (
                id INT PRIMARY KEY AUTO_INCREMENT,
                name VARCHAR(255) NOT NULL,
                email VARCHAR(255),
                phone VARCHAR(50),
                address TEXT,
                total_purchases DECIMAL(10,2) DEFAULT 0,
                balance DECIMAL(10,2) DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_name (name),
                INDEX idx_email (email)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
        
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS suppliers (
                id INT PRIMARY KEY AUTO_INCREMENT,
                name VARCHAR(255) NOT NULL,
                contact VARCHAR(255),
                phone VARCHAR(50),
                email VARCHAR(255),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
        
        console.log(`✅ Created database for client: ${clientId}`);
        
    } catch (error) {
        console.error(`❌ Error creating database for ${clientId}:`, error);
        throw error;
    } finally {
        await connection.end();
    }
}

// ============================================
// 4. API للعميل (للوصول لبياناته)
// ============================================
app.get('/api/client/:client_id/data', async (req, res) => {
    try {
        const { client_id } = req.params;
        const { table } = req.query;
        
        if (!table || !['products', 'sales', 'customers', 'suppliers'].includes(table)) {
            return res.status(400).json({
                success: false,
                message: 'اسم الجدول غير صالح'
            });
        }
        
        const connection = await mysql.createConnection({
            host: dbConfig.host,
            user: dbConfig.user,
            password: dbConfig.password,
            database: client_id
        });
        
        const [data] = await connection.execute(`SELECT * FROM ${table} ORDER BY created_at DESC LIMIT 100`);
        
        await connection.end();
        
        res.json({
            success: true,
            count: data.length,
            data: data
        });
        
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// ============================================
// 5. النسخ الاحتياطي
// ============================================
app.post('/api/backup/:client_id', async (req, res) => {
    try {
        const { client_id } = req.params;
        
        // التحقق من وجود العميل
        const connection = await getConnection();
        const [clients] = await connection.execute(
            'SELECT * FROM clients WHERE client_id = ?',
            [client_id]
        );
        await connection.end();
        
        if (clients.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'العميل غير موجود'
            });
        }
        
        // إنشاء نسخة احتياطية (يحتاج mysqldump)
        const backupPath = await createBackup(client_id);
        
        res.json({
            success: true,
            backup_url: `/backups/${path.basename(backupPath)}`,
            created_at: new Date().toISOString()
        });
        
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

async function createBackup(clientId) {
    const { exec } = require('child_process');
    const util = require('util');
    const execPromise = util.promisify(exec);
    
    const backupDir = path.join(__dirname, 'backups', clientId);
    await fs.mkdir(backupDir, { recursive: true });
    
    const backupFile = path.join(backupDir, `backup_${Date.now()}.sql`);
    
    const command = `mysqldump -u ${dbConfig.user} -p${dbConfig.password} ${clientId} > ${backupFile}`;
    
    try {
        await execPromise(command);
        return backupFile;
    } catch (error) {
        console.error('Backup error:', error);
        throw new Error('فشل إنشاء النسخة الاحتياطية');
    }
}

// ============================================
// 6. لوحة تحكم الإدارة
// ============================================
app.get('/admin/clients', async (req, res) => {
    try {
        const connection = await getConnection();
        const [clients] = await connection.execute(
            `SELECT c.*, l.type as license_type, l.expires_at 
             FROM clients c 
             LEFT JOIN licenses l ON c.license_key = l.license_key 
             ORDER BY c.created_at DESC`
        );
        await connection.end();
        
        res.json({
            success: true,
            count: clients.length,
            clients: clients
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// ============================================
// إعداد قاعدة البيانات الإدارية
// ============================================
async function setupManagementDatabase() {
    const connection = await mysql.createConnection({
        host: dbConfig.host,
        user: dbConfig.user,
        password: dbConfig.password
    });
    
    try {
        // إنشاء قاعدة البيانات
        await connection.execute(`CREATE DATABASE IF NOT EXISTS \`${dbConfig.database}\``);
        await connection.execute(`USE \`${dbConfig.database}\``);
        
        // جدول الرخص
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS licenses (
                id INT PRIMARY KEY AUTO_INCREMENT,
                license_key VARCHAR(255) UNIQUE NOT NULL,
                type ENUM('monthly', 'yearly', 'lifetime') NOT NULL,
                expires_at DATE,
                features TEXT,
                client_id VARCHAR(100),
                activated_at TIMESTAMP NULL,
                status ENUM('active', 'used', 'expired') DEFAULT 'active',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_license_key (license_key),
                INDEX idx_client_id (client_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
        
        // جدول العملاء
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS clients (
                id INT PRIMARY KEY AUTO_INCREMENT,
                client_id VARCHAR(100) UNIQUE NOT NULL,
                client_name VARCHAR(255),
                contact_email VARCHAR(255),
                license_key VARCHAR(255),
                hardware_id VARCHAR(255),
                status ENUM('active', 'suspended', 'expired') DEFAULT 'active',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_client_id (client_id),
                INDEX idx_license_key (license_key)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
        
        console.log('✅ Management database setup complete');
        
    } catch (error) {
        console.error('❌ Database setup error:', error);
        throw error;
    } finally {
        await connection.end();
    }
}

// ============================================
// تشغيل السيرفر
// ============================================
const PORT = process.env.PORT || 3000;

async function startServer() {
    try {
        // إعداد قاعدة البيانات
        await setupManagementDatabase();
        
        // تشغيل السيرفر
        app.listen(PORT, () => {
            console.log(`🚀 CATCH POS API Server running on port ${PORT}`);
            console.log(`📡 Health check: http://localhost:${PORT}/api/health`);
            console.log(`📚 API Docs: http://localhost:${PORT}/`);
        });
    } catch (error) {
        console.error('❌ Failed to start server:', error);
        process.exit(1);
    }
}

// تشغيل السيرفر
startServer();

// معالجة الأخطاء غير المتوقعة
process.on('unhandledRejection', (error) => {
    console.error('Unhandled Rejection:', error);
});

process.on('uncaughtException', (error) => {
    console.error('Uncaught Exception:', error);
    process.exit(1);
});


