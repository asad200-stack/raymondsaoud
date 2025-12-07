# CATCH POS API Server

## 📦 التثبيت السريع

### 1. تثبيت المكتبات
```bash
npm install
```

### 2. إعداد قاعدة البيانات
```bash
npm run setup
```

أو يدوياً:
```bash
node setup.js
```

### 3. إنشاء رخص تجريبية
```bash
mysql -u root -p catchpos_management < CREATE_TEST_LICENSES.sql
```

### 4. تشغيل السيرفر
```bash
npm start
```

## 🔧 الإعداد اليدوي

### إنشاء ملف .env
```env
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=your_password
DB_NAME=catchpos_management
PORT=3000
NODE_ENV=production
```

## 📡 API Endpoints

### 1. فحص الحالة
```
GET /api/health
```

### 2. تفعيل الرخصة
```
POST /api/activate
Body: {
    "license_key": "TEST-MONTHLY-001",
    "client_name": "اسم العميل",
    "contact_email": "email@example.com",
    "hardware_id": "optional"
}
```

### 3. التحقق من الرخصة
```
GET /api/verify/:license_key
```

### 4. بيانات العميل
```
GET /api/client/:client_id/data?table=products
```

## 🚀 النشر على السيرفر

### باستخدام PM2
```bash
pm2 start server.js --name catchpos-api
pm2 save
pm2 startup
```

### باستخدام Nginx
راجع `API_SETUP_GUIDE.md` للتفاصيل

## 🧪 الاختبار

```bash
# فحص الحالة
curl http://localhost:3000/api/health

# التحقق من الرخصة
curl http://localhost:3000/api/verify/TEST-MONTHLY-001

# تفعيل الرخصة
curl -X POST http://localhost:3000/api/activate \
  -H "Content-Type: application/json" \
  -d '{
    "license_key": "TEST-MONTHLY-001",
    "client_name": "Test Client",
    "contact_email": "test@example.com"
  }'
```


