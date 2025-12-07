// ============================================
// API Server للتفعيل وإدارة العملاء
// ============================================

const express = require('express');
const mysql = require('mysql2/promise');
const crypto = require('crypto');
const app = express();

app.use(express.json());

// إعدادات قاعدة البيانات
const dbConfig = {
    host: 'localhost',
    user: 'root',
    password: 'your_password',
    database: 'catchpos_management'
};

// ============================================
// 1. تفعيل الرخصة
// ============================================
app.post('/api/activate', async (req, res) => {
    try {
        const { license_key, client_name, contact_email } = req.body;
        
        // التحقق من صحة الرخصة
        const connection = await mysql.createConnection(dbConfig);
        const [licenses] = await connection.execute(
            'SELECT * FROM licenses WHERE license_key = ? AND status = "active"',
            [license_key]
        );
        
        if (licenses.length === 0) {
            return res.status(400).json({ 
                success: false, 
                message: 'الترخيص غير صالح أو منتهي' 
            });
        }
        
        const license = licenses[0];
        
        // إنشاء client_id فريد
        const client_id = `CLIENT_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
        
        // إنشاء قاعدة بيانات للعميل
        await createClientDatabase(client_id);
        
        // حفظ بيانات العميل
        await connection.execute(
            `INSERT INTO clients (client_id, client_name, contact_email, license_key, created_at, status) 
             VALUES (?, ?, ?, ?, NOW(), 'active')`,
            [client_id, client_name, contact_email, license_key]
        );
        
        // تحديث حالة الرخصة
        await connection.execute(
            'UPDATE licenses SET client_id = ?, activated_at = NOW() WHERE license_key = ?',
            [client_id, license_key]
        );
        
        await connection.end();
        
        res.json({
            success: true,
            client_id: client_id,
            license: {
                type: license.type,
                expires_at: license.expires_at,
                features: JSON.parse(license.features || '[]')
            },
            api_url: `https://your-api.com/api/client/${client_id}`
        });
        
    } catch (error) {
        console.error('Activation error:', error);
        res.status(500).json({ 
            success: false, 
            message: 'خطأ في التفعيل' 
        });
    }
});

// ============================================
// 2. التحقق من الرخصة
// ============================================
app.get('/api/verify/:license_key', async (req, res) => {
    try {
        const { license_key } = req.params;
        
        const connection = await mysql.createConnection(dbConfig);
        const [licenses] = await connection.execute(
            `SELECT l.*, c.client_id, c.status as client_status 
             FROM licenses l 
             LEFT JOIN clients c ON l.client_id = c.client_id 
             WHERE l.license_key = ?`,
            [license_key]
        );
        
        await connection.end();
        
        if (licenses.length === 0) {
            return res.json({ 
                valid: false, 
                message: 'الترخيص غير موجود' 
            });
        }
        
        const license = licenses[0];
        const now = new Date();
        const expiresAt = new Date(license.expires_at);
        
        if (expiresAt < now && license.type !== 'lifetime') {
            return res.json({ 
                valid: false, 
                message: 'الترخيص منتهي الصلاحية' 
            });
        }
        
        res.json({
            valid: true,
            license: {
                type: license.type,
                expires_at: license.expires_at,
                days_left: Math.ceil((expiresAt - now) / (1000 * 60 * 60 * 24)),
                features: JSON.parse(license.features || '[]')
            }
        });
        
    } catch (error) {
        console.error('Verification error:', error);
        res.status(500).json({ 
            valid: false, 
            message: 'خطأ في التحقق' 
        });
    }
});

// ============================================
// 3. إنشاء قاعدة بيانات للعميل
// ============================================
async function createClientDatabase(client_id) {
    const connection = await mysql.createConnection({
        host: dbConfig.host,
        user: dbConfig.user,
        password: dbConfig.password
    });
    
    // إنشاء قاعدة البيانات
    await connection.execute(`CREATE DATABASE IF NOT EXISTS ${client_id}`);
    
    // استخدام قاعدة البيانات الجديدة
    await connection.execute(`USE ${client_id}`);
    
    // إنشاء الجداول الأساسية
    await connection.execute(`
        CREATE TABLE IF NOT EXISTS products (
            id INT PRIMARY KEY AUTO_INCREMENT,
            name VARCHAR(255),
            barcode VARCHAR(100),
            price DECIMAL(10,2),
            stock INT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `);
    
    await connection.execute(`
        CREATE TABLE IF NOT EXISTS sales (
            id INT PRIMARY KEY AUTO_INCREMENT,
            invoice_number VARCHAR(100),
            customer VARCHAR(255),
            amount DECIMAL(10,2),
            payment_method VARCHAR(50),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `);
    
    await connection.execute(`
        CREATE TABLE IF NOT EXISTS customers (
            id INT PRIMARY KEY AUTO_INCREMENT,
            name VARCHAR(255),
            email VARCHAR(255),
            phone VARCHAR(50),
            total_purchases DECIMAL(10,2) DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `);
    
    await connection.end();
}

// ============================================
// 4. API للعميل (للوصول لبياناته)
// ============================================
app.get('/api/client/:client_id/data', async (req, res) => {
    try {
        const { client_id } = req.params;
        const { table } = req.query; // products, sales, customers
        
        const connection = await mysql.createConnection({
            host: dbConfig.host,
            user: dbConfig.user,
            password: dbConfig.password,
            database: client_id
        });
        
        const [data] = await connection.execute(`SELECT * FROM ${table} LIMIT 100`);
        
        await connection.end();
        
        res.json({ success: true, data });
        
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// ============================================
// 5. النسخ الاحتياطي
// ============================================
app.post('/api/backup/:client_id', async (req, res) => {
    try {
        const { client_id } = req.params;
        
        // إنشاء نسخة احتياطية من قاعدة البيانات
        const backup = await createBackup(client_id);
        
        res.json({
            success: true,
            backup_url: backup.url,
            created_at: backup.created_at
        });
        
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

async function createBackup(client_id) {
    // استخدام mysqldump أو أداة أخرى
    // حفظ الملف في /backups/client_id/
    return {
        url: `/backups/${client_id}/backup_${Date.now()}.sql`,
        created_at: new Date()
    };
}

// ============================================
// 6. لوحة تحكم الإدارة (للمطور)
// ============================================
app.get('/admin/clients', async (req, res) => {
    try {
        const connection = await mysql.createConnection(dbConfig);
        const [clients] = await connection.execute(
            'SELECT * FROM clients ORDER BY created_at DESC'
        );
        await connection.end();
        
        res.json({ success: true, clients });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// ============================================
// تشغيل السيرفر
// ============================================
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`🚀 API Server running on port ${PORT}`);
});

// ============================================
// إنشاء جداول الإدارة (تشغيل مرة واحدة)
// ============================================
async function setupManagementDatabase() {
    const connection = await mysql.createConnection({
        host: dbConfig.host,
        user: dbConfig.user,
        password: dbConfig.password
    });
    
    await connection.execute(`CREATE DATABASE IF NOT EXISTS ${dbConfig.database}`);
    await connection.execute(`USE ${dbConfig.database}`);
    
    // جدول الرخص
    await connection.execute(`
        CREATE TABLE IF NOT EXISTS licenses (
            id INT PRIMARY KEY AUTO_INCREMENT,
            license_key VARCHAR(255) UNIQUE,
            type ENUM('monthly', 'yearly', 'lifetime'),
            expires_at DATE,
            features TEXT,
            client_id VARCHAR(100),
            activated_at TIMESTAMP NULL,
            status ENUM('active', 'used', 'expired') DEFAULT 'active',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `);
    
    // جدول العملاء
    await connection.execute(`
        CREATE TABLE IF NOT EXISTS clients (
            id INT PRIMARY KEY AUTO_INCREMENT,
            client_id VARCHAR(100) UNIQUE,
            client_name VARCHAR(255),
            contact_email VARCHAR(255),
            license_key VARCHAR(255),
            status ENUM('active', 'suspended', 'expired') DEFAULT 'active',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `);
    
    await connection.end();
    console.log('✅ Management database setup complete');
}

// تشغيل الإعداد (مرة واحدة)
// setupManagementDatabase();


