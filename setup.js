// ============================================
// سكريبت الإعداد التلقائي
// ============================================

require('dotenv').config();
const mysql = require('mysql2/promise');
const readline = require('readline');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

function question(query) {
    return new Promise(resolve => rl.question(query, resolve));
}

async function setup() {
    console.log('🚀 CATCH POS API Setup\n');
    
    // جمع معلومات قاعدة البيانات
    const dbHost = await question('Database Host [localhost]: ') || 'localhost';
    const dbUser = await question('Database User [root]: ') || 'root';
    const dbPassword = await question('Database Password: ');
    const dbName = await question('Management Database Name [catchpos_management]: ') || 'catchpos_management';
    
    console.log('\n📦 Setting up database...\n');
    
    try {
        const connection = await mysql.createConnection({
            host: dbHost,
            user: dbUser,
            password: dbPassword
        });
        
        // إنشاء قاعدة البيانات
        await connection.execute(`CREATE DATABASE IF NOT EXISTS \`${dbName}\``);
        await connection.execute(`USE \`${dbName}\``);
        
        // إنشاء الجداول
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
        
        await connection.end();
        
        // إنشاء ملف .env
        const fs = require('fs');
        const envContent = `DB_HOST=${dbHost}
DB_USER=${dbUser}
DB_PASSWORD=${dbPassword}
DB_NAME=${dbName}
PORT=3000
NODE_ENV=production
`;
        
        fs.writeFileSync('.env', envContent);
        
        console.log('✅ Database setup complete!');
        console.log('✅ .env file created!');
        console.log('\n📝 Next steps:');
        console.log('1. Run: npm start');
        console.log('2. Create test licenses in MySQL');
        console.log('3. Test API: http://localhost:3000/api/health\n');
        
    } catch (error) {
        console.error('❌ Setup failed:', error.message);
        process.exit(1);
    }
    
    rl.close();
}

setup();


