# دليل إعداد API على السيرفر - خطوة بخطوة

## 📋 المتطلبات الأساسية

### ما ستحتاجه:
1. استضافة مع Node.js (أو VPS)
2. قاعدة بيانات MySQL
3. معرفة أساسية بـ Terminal/Command Line

---

## 🚀 الطريقة 1: استضافة جاهزة (أسهل)

### الخطوة 1: شراء استضافة
**الخيارات الموصى بها:**
- **Hostinger**: $5-10/شهر (يدعم Node.js)
- **DigitalOcean**: $12/شهر (VPS كامل)
- **Heroku**: مجاني للبداية (سهل جداً)

### الخطوة 2: إعداد Node.js
إذا كانت الاستضافة تدعم Node.js:
1. افتح cPanel
2. ابحث عن "Node.js" أو "Node.js Selector"
3. أنشئ تطبيق Node.js جديد
4. اختر الإصدار 18.x أو أحدث

---

## 🖥️ الطريقة 2: VPS (تحكم كامل)

### الخطوة 1: شراء VPS
- **DigitalOcean**: $12/شهر
- **Linode**: $12/شهر
- **AWS EC2**: حسب الاستخدام

### الخطوة 2: الاتصال بالسيرفر
```bash
ssh root@your-server-ip
```

### الخطوة 3: تثبيت Node.js
```bash
# تحديث النظام
apt update && apt upgrade -y

# تثبيت Node.js 18
curl -fsSL https://deb.nodesource.com/setup_18.x | bash -
apt install -y nodejs

# التحقق من التثبيت
node --version
npm --version
```

### الخطوة 4: تثبيت MySQL
```bash
apt install -y mysql-server

# إعداد MySQL
mysql_secure_installation

# إنشاء قاعدة بيانات
mysql -u root -p
```

في MySQL:
```sql
CREATE DATABASE catchpos_management;
CREATE USER 'catchpos_user'@'localhost' IDENTIFIED BY 'your_strong_password';
GRANT ALL PRIVILEGES ON catchpos_management.* TO 'catchpos_user'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```

### الخطوة 5: تثبيت PM2 (لإدارة العملية)
```bash
npm install -g pm2
```

---

## 📦 الخطوة 3: رفع الملفات

### إنشاء مجلد المشروع
```bash
mkdir -p /var/www/catchpos-api
cd /var/www/catchpos-api
```

### رفع الملفات
استخدم FTP أو SCP:
```bash
# من جهازك المحلي
scp -r api-files/* root@your-server-ip:/var/www/catchpos-api/
```

أو استخدم FileZilla أو أي برنامج FTP.

---

## ⚙️ الخطوة 4: إعداد المشروع

### تثبيت المكتبات المطلوبة
```bash
cd /var/www/catchpos-api
npm init -y
npm install express mysql2 crypto dotenv cors
```

### إنشاء ملف .env
```bash
nano .env
```

أضف:
```
DB_HOST=localhost
DB_USER=catchpos_user
DB_PASSWORD=your_strong_password
DB_NAME=catchpos_management
PORT=3000
NODE_ENV=production
```

### إنشاء ملف package.json
```json
{
  "name": "catchpos-api",
  "version": "1.0.0",
  "main": "server.js",
  "scripts": {
    "start": "node server.js",
    "dev": "nodemon server.js"
  },
  "dependencies": {
    "express": "^4.18.2",
    "mysql2": "^3.6.0",
    "cors": "^2.8.5",
    "dotenv": "^16.3.1"
  }
}
```

---

## 🔧 الخطوة 5: إعداد Nginx (اختياري)

### تثبيت Nginx
```bash
apt install -y nginx
```

### إنشاء ملف الإعداد
```bash
nano /etc/nginx/sites-available/catchpos-api
```

أضف:
```nginx
server {
    listen 80;
    server_name your-domain.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

### تفعيل الموقع
```bash
ln -s /etc/nginx/sites-available/catchpos-api /etc/nginx/sites-enabled/
nginx -t
systemctl restart nginx
```

---

## 🔒 الخطوة 6: إعداد SSL (HTTPS)

### تثبيت Certbot
```bash
apt install -y certbot python3-certbot-nginx
```

### الحصول على شهادة SSL
```bash
certbot --nginx -d your-domain.com
```

---

## 🚀 الخطوة 7: تشغيل API

### باستخدام PM2
```bash
cd /var/www/catchpos-api
pm2 start server.js --name catchpos-api
pm2 save
pm2 startup
```

### التحقق من التشغيل
```bash
pm2 status
pm2 logs catchpos-api
```

---

## 🧪 الخطوة 8: اختبار API

### من المتصفح:
```
http://your-domain.com/api/verify/TEST123
```

### من Terminal:
```bash
curl http://localhost:3000/api/verify/TEST123
```

---

## 📝 الخطوة 9: إنشاء رخص تجريبية

اتصل بـ MySQL:
```bash
mysql -u catchpos_user -p catchpos_management
```

أدخل بيانات تجريبية:
```sql
INSERT INTO licenses (license_key, type, expires_at, features, status) 
VALUES 
('TEST-MONTHLY-001', 'monthly', DATE_ADD(NOW(), INTERVAL 1 MONTH), '["pos","reports"]', 'active'),
('TEST-YEARLY-001', 'yearly', DATE_ADD(NOW(), INTERVAL 1 YEAR), '["pos","reports","inventory"]', 'active'),
('TEST-LIFETIME-001', 'lifetime', NULL, '["pos","reports","inventory","api"]', 'active');
```

---

## 🔧 الصيانة

### عرض السجلات
```bash
pm2 logs catchpos-api
```

### إعادة التشغيل
```bash
pm2 restart catchpos-api
```

### تحديث الكود
```bash
cd /var/www/catchpos-api
git pull  # إذا كنت تستخدم Git
# أو ارفع الملفات الجديدة
pm2 restart catchpos-api
```

---

## 🆘 حل المشاكل الشائعة

### المشكلة: API لا يعمل
```bash
# تحقق من PM2
pm2 status

# تحقق من السجلات
pm2 logs catchpos-api

# تحقق من المنفذ
netstat -tulpn | grep 3000
```

### المشكلة: خطأ في قاعدة البيانات
```bash
# تحقق من اتصال MySQL
mysql -u catchpos_user -p catchpos_management

# تحقق من الجداول
SHOW TABLES;
```

### المشكلة: Nginx لا يعمل
```bash
# تحقق من الإعدادات
nginx -t

# إعادة تشغيل
systemctl restart nginx

# تحقق من السجلات
tail -f /var/log/nginx/error.log
```

---

## 📞 الدعم

إذا واجهت مشكلة:
1. تحقق من السجلات: `pm2 logs`
2. تحقق من قاعدة البيانات: `mysql -u user -p`
3. تحقق من Nginx: `systemctl status nginx`


