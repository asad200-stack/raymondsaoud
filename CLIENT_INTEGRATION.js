// ============================================
// كود التكامل في النظام الحالي (script.js)
// ============================================

// إعدادات API
const API_CONFIG = {
    baseUrl: 'https://your-api.com/api',
    verifyInterval: 24 * 60 * 60 * 1000 // كل 24 ساعة
};

// ============================================
// 1. تفعيل الرخصة عبر API
// ============================================
async function activateLicenseViaAPI(licenseKey, clientName, contactEmail) {
    try {
        const response = await fetch(`${API_CONFIG.baseUrl}/activate`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                license_key: licenseKey,
                client_name: clientName,
                contact_email: contactEmail
            })
        });
        
        const data = await response.json();
        
        if (data.success) {
            // حفظ بيانات العميل محلياً
            localStorage.setItem('client_id', data.client_id);
            localStorage.setItem('api_url', data.api_url);
            localStorage.setItem('license_data', JSON.stringify(data.license));
            
            return {
                ok: true,
                client_id: data.client_id,
                license: data.license
            };
        } else {
            return {
                ok: false,
                msg: data.message || 'فشل التفعيل'
            };
        }
        
    } catch (error) {
        console.error('API Activation error:', error);
        return {
            ok: false,
            msg: 'خطأ في الاتصال بالخادم'
        };
    }
}

// ============================================
// 2. التحقق من الرخصة (دوري)
// ============================================
async function verifyLicenseViaAPI() {
    const licenseKey = localStorage.getItem('license_key');
    const clientId = localStorage.getItem('client_id');
    
    if (!licenseKey || !clientId) {
        return { valid: false, message: 'لا توجد بيانات ترخيص' };
    }
    
    try {
        const response = await fetch(`${API_CONFIG.baseUrl}/verify/${licenseKey}`);
        const data = await response.json();
        
        if (data.valid) {
            // تحديث بيانات الرخصة المحلية
            localStorage.setItem('license_data', JSON.stringify(data.license));
            localStorage.setItem('last_verification', new Date().toISOString());
            
            return data;
        } else {
            // الرخصة غير صالحة - تعطيل النظام
            deactivateSystem();
            return data;
        }
        
    } catch (error) {
        console.error('License verification error:', error);
        // في حالة خطأ الاتصال، نسمح بالاستخدام المحلي
        return { valid: true, offline: true };
    }
}

// ============================================
// 3. التحقق التلقائي الدوري
// ============================================
function startLicenseVerification() {
    // التحقق فوراً
    verifyLicenseViaAPI();
    
    // التحقق كل 24 ساعة
    setInterval(() => {
        verifyLicenseViaAPI();
    }, API_CONFIG.verifyInterval);
    
    // التحقق عند تحميل الصفحة
    window.addEventListener('load', () => {
        const lastVerification = localStorage.getItem('last_verification');
        if (lastVerification) {
            const lastCheck = new Date(lastVerification);
            const now = new Date();
            const hoursSinceCheck = (now - lastCheck) / (1000 * 60 * 60);
            
            // إذا مر أكثر من 24 ساعة، تحقق فوراً
            if (hoursSinceCheck >= 24) {
                verifyLicenseViaAPI();
            }
        }
    });
}

// ============================================
// 4. تعطيل النظام عند انتهاء الرخصة
// ============================================
function deactivateSystem() {
    // إخفاء الواجهة الرئيسية
    const mainScreen = document.getElementById('mainScreen');
    if (mainScreen) {
        mainScreen.style.display = 'none';
    }
    
    // إظهار رسالة التفعيل
    const loginScreen = document.getElementById('loginScreen');
    if (loginScreen) {
        loginScreen.classList.add('active');
    }
    
    // إظهار رسالة
    showMessage('انتهت صلاحية الترخيص. يرجى التفعيل مرة أخرى.', 'error');
    
    // مسح البيانات المحلية
    localStorage.removeItem('license_key');
    localStorage.removeItem('client_id');
    localStorage.removeItem('license_data');
}

// ============================================
// 5. تعديل دالة التفعيل الحالية
// ============================================
// في script.js، استبدل activateWithCode بـ:

async function activateWithCodeNew(codeRaw, clientName, contactEmail) {
    // محاولة التفعيل عبر API أولاً
    const apiResult = await activateLicenseViaAPI(codeRaw, clientName, contactEmail);
    
    if (apiResult.ok) {
        // نجح التفعيل عبر API
        return {
            ok: true,
            state: {
                type: apiResult.license.type,
                activated: true,
                expires_at: apiResult.license.expires_at
            }
        };
    } else {
        // فشل API - جرب التفعيل المحلي (للتوافق مع النسخة القديمة)
        return activateWithCode(codeRaw);
    }
}

// ============================================
// 6. مزامنة البيانات (اختياري)
// ============================================
async function syncDataToCloud() {
    const clientId = localStorage.getItem('client_id');
    const apiUrl = localStorage.getItem('api_url');
    
    if (!clientId || !apiUrl) {
        return; // لا يوجد تكامل سحابي
    }
    
    try {
        // مزامنة المنتجات
        const products = loadFromStorage('products', []);
        await fetch(`${apiUrl}/sync/products`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ products })
        });
        
        // مزامنة المبيعات
        const sales = loadFromStorage('sales', []);
        await fetch(`${apiUrl}/sync/sales`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sales })
        });
        
        console.log('✅ Data synced to cloud');
        
    } catch (error) {
        console.error('Sync error:', error);
    }
}

// ============================================
// 7. إضافة في DOMContentLoaded
// ============================================
// في script.js، أضف في document.addEventListener('DOMContentLoaded'):

document.addEventListener('DOMContentLoaded', function() {
    // ... الكود الحالي ...
    
    // بدء التحقق من الرخصة
    startLicenseVerification();
    
    // مزامنة البيانات كل ساعة (اختياري)
    setInterval(syncDataToCloud, 60 * 60 * 1000);
});


