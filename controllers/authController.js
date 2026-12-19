// controllers/authController.js
// 🎓 MVC Mimarisi - Authentication, Registration, Login & Logout Controller Katmanı

const crypto = require('crypto');
const UserModel = require('../models/userModel');
const mailService = require('../services/mailService');

const AUTH_SECRET = process.env.SESSION_SECRET || 'alumni_platform_secure_jwt_secret_key_2026';
const COOKIE_NAME = 'alumni_session';

// Güvenli password hashleme fonksiyonu (Node.js built-in crypto)
function hashPassword(password) {
    if (!password) return null;
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${hash}`;
}

// Güvenli timing-safe password doğrulama
function verifyPassword(inputPassword, storedHash) {
    if (!inputPassword) return false;

    // Şifre hash formatı: "salt:hash" (gerçek kayıt veya şifre sıfırlama sonrası)
    if (storedHash && storedHash.includes(':')) {
        const [salt, key] = storedHash.split(':');
        if (!salt || !key) return false;
        const calculatedBuf = crypto.scryptSync(inputPassword, salt, 64);
        const keyBuf = Buffer.from(key, 'hex');
        if (calculatedBuf.length !== keyBuf.length) return false;
        return crypto.timingSafeEqual(calculatedBuf, keyBuf);
    }

    // Seed / demo kullanıcıları için geliştirme fallback'i
    if (inputPassword === 'password123' || inputPassword === '123456') {
        return true;
    }

    return false;
}

// 24 saatlik tek kullanımlık e-posta doğrulama token'ı + SHA-256 hash
function hashOpaqueToken(rawToken) {
    return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

function generateEmailVerificationToken() {
    const rawToken = crypto.randomBytes(32).toString('hex');
    return {
        rawToken,
        tokenHash: hashOpaqueToken(rawToken),
        expiresAt: Date.now() + (24 * 60 * 60 * 1000)
    };
}

// Resend rate-limit (e-posta başına 60 saniye bekleme)
const resendCooldownMap = new Map();
const RESEND_COOLDOWN_MS = 60 * 1000;

// Şifre sıfırlama için 15 dakikalık HMAC imzalı token üretimi
function generateResetToken(user) {
    const payload = {
        id: user.id,
        email: user.email,
        purpose: 'password_reset',
        exp: Date.now() + (15 * 60 * 1000) // 15 dakika geçerli
    };
    const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = crypto.createHmac('sha256', AUTH_SECRET).update(encodedPayload).digest('base64url');
    return `${encodedPayload}.${signature}`;
}

// Şifre sıfırlama token doğrulama
function verifyResetToken(token) {
    const payload = verifyAuthToken(token);
    if (!payload || payload.purpose !== 'password_reset') return null;
    return payload;
}

// Güvenli HMAC imzalı auth token üretimi
function generateAuthToken(user) {
    const payload = {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        iat: Date.now(),
        exp: Date.now() + (7 * 24 * 60 * 60 * 1000) // 7 gün geçerli
    };
    const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = crypto.createHmac('sha256', AUTH_SECRET).update(encodedPayload).digest('base64url');
    return `${encodedPayload}.${signature}`;
}

// Token doğrulama
function verifyAuthToken(token) {
    if (!token || typeof token !== 'string' || !token.includes('.')) return null;
    const [encodedPayload, signature] = token.split('.');
    const expectedSignature = crypto.createHmac('sha256', AUTH_SECRET).update(encodedPayload).digest('base64url');
    
    if (signature !== expectedSignature) return null;

    try {
        const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
        if (payload.exp && Date.now() > payload.exp) return null;
        return payload;
    } catch (e) {
        return null;
    }
}

const authController = {
    // 📝 [GET /register] Kayıt formunu gösterir
    showRegister: (req, res) => {
        res.render('register', {
            error: null,
            success: null,
            formData: {
                role: 'Student',
                name: '',
                email: '',
                department: '',
                company: '',
                graduation_year: '',
                bio: '',
                phone: '',
                linkedin_url: '',
                github_url: ''
            }
        });
    },

    // ➕ [POST /register] Kayıt formundan gelen verileri işler ve kullanıcı oluşturur
    processRegister: async (req, res) => {
        const {
            name,
            email,
            password,
            password_confirm,
            role,
            department,
            company,
            graduation_year,
            bio,
            phone,
            linkedin_url,
            github_url
        } = req.body;

        const formData = {
            name: name || '',
            email: email || '',
            role: role || 'Student',
            department: department || '',
            company: company || '',
            graduation_year: graduation_year || '',
            bio: bio || '',
            phone: phone || '',
            linkedin_url: linkedin_url || '',
            github_url: github_url || ''
        };

        // 1. Temel Validasyonlar
        if (!name || !name.trim()) {
            return res.status(400).render('register', {
                error: 'Please provide your full legal name.',
                success: null,
                formData
            });
        }

        if (!email || !email.trim()) {
            return res.status(400).render('register', {
                error: 'Please enter a valid email address.',
                success: null,
                formData
            });
        }

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email.trim())) {
            return res.status(400).render('register', {
                error: 'Please enter a well-formed email format (e.g. name@university.edu).',
                success: null,
                formData
            });
        }

        if (!password || password.length < 6) {
            return res.status(400).render('register', {
                error: 'Password must be at least 6 characters long.',
                success: null,
                formData
            });
        }

        if (password !== password_confirm) {
            return res.status(400).render('register', {
                error: 'Passwords do not match. Please verify and re-type.',
                success: null,
                formData
            });
        }

        if (!department || !department.trim()) {
            return res.status(400).render('register', {
                error: 'Please select or enter your academic department.',
                success: null,
                formData
            });
        }

        // 2. Role Göre İş Mantığı Validasyonu (DDD kuralları)
        const currentYear = new Date().getFullYear();
        if (graduation_year) {
            const gradYearNum = parseInt(graduation_year, 10);
            if (isNaN(gradYearNum) || gradYearNum < 1950 || gradYearNum > currentYear + 10) {
                return res.status(400).render('register', {
                    error: `Please provide a reasonable graduation year between 1950 and ${currentYear + 10}.`,
                    success: null,
                    formData
                });
            }
        }

        try {
            // 3. Mükerrer E-posta Kontrolü
            const existingUser = await UserModel.findByEmail(email.trim());
            if (existingUser) {
                return res.status(409).render('register', {
                    error: 'An account with this email address is already registered. Please sign in or use another email.',
                    success: null,
                    formData
                });
            }

            // 4. Şifreyi Hashle ve Kullanıcıyı Unverified Olarak Oluştur (24 saatlik hash'li doğrulama token'ı)
            const passwordHash = hashPassword(password);
            const { rawToken, tokenHash, expiresAt } = generateEmailVerificationToken();
            const newUser = await UserModel.create({
                name: name.trim(),
                email: email.trim().toLowerCase(),
                password_hash: passwordHash,
                role: role === 'Student' ? 'Student' : 'Alumni',
                department: department.trim(),
                company: company ? company.trim() : null,
                graduation_year: graduation_year ? parseInt(graduation_year, 10) : null,
                bio: bio ? bio.trim() : null,
                phone: phone ? phone.trim() : null,
                linkedin_url: linkedin_url ? linkedin_url.trim() : null,
                github_url: github_url ? github_url.trim() : null,
                is_verified: false,
                verification_token_hash: tokenHash,
                verification_token_expires: expiresAt
            });

            // 📧 Outservice: Doğrulama e-postası gönder (resilient — mail servisi düşse bile kullanıcı kaydedilir)
            const baseUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
            const verifyUrl = `${baseUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;
            mailService.sendVerificationEmail({ user: newUser, verifyUrl })
                .catch(err => console.error('Verification email error:', err.message));

            // Doğrulama bekleme mesajıyla giriş sayfasına yönlendir
            res.redirect(`/login?verify_sent=true&email=${encodeURIComponent(newUser.email)}`);
        } catch (err) {
            console.error('Registration processing error:', err);
            res.status(500).render('register', {
                error: 'An unexpected system error occurred during registration. Please try again.',
                success: null,
                formData
            });
        }
    },

    // ✅ [GET /verify-email?token=...] Tek kullanımlık 24 saatlik doğrulama bağlantısı
    verifyEmail: async (req, res) => {
        const rawToken = (req.query.token || '').trim();
        if (!rawToken) {
            return res.status(400).render('login', {
                error: 'Verification link is invalid or missing.',
                success: null,
                email: '',
                returnTo: '',
                showResend: true
            });
        }
        try {
            const tokenHash = hashOpaqueToken(rawToken);
            const user = await UserModel.findByVerificationTokenHash(tokenHash);
            if (!user || (user.verification_token_expires && Date.now() > Number(user.verification_token_expires))) {
                return res.status(400).render('login', {
                    error: 'Verification link has expired or already been used. You can request a new link below.',
                    success: null,
                    email: user ? user.email : '',
                    returnTo: '',
                    showResend: true
                });
            }

            await UserModel.patch(user.id, {
                is_verified: true,
                verification_token_hash: null,
                verification_token_expires: null
            });

            return res.redirect(`/login?verified=true&email=${encodeURIComponent(user.email)}`);
        } catch (err) {
            console.error('Verify email error:', err);
            return res.status(500).render('login', {
                error: 'An unexpected error occurred while verifying your email.',
                success: null,
                email: '',
                returnTo: ''
            });
        }
    },

    // 🔁 [POST /resend-verification] Rate-limited (60s) nötr doğrulama e-postası tekrar gönderimi
    resendVerification: async (req, res) => {
        const email = (req.body.email || '').trim().toLowerCase();
        const neutralMsg = 'If an unverified account exists for that email, a new verification link has been sent.';
        if (!email) {
            return res.status(400).render('login', {
                error: 'Please enter your email address first.',
                success: null,
                email: '',
                returnTo: '',
                showResend: true
            });
        }

        const lastSent = resendCooldownMap.get(email) || 0;
        if (Date.now() - lastSent < RESEND_COOLDOWN_MS) {
            return res.status(429).render('login', {
                error: 'Please wait a minute before requesting another verification email.',
                success: null,
                email,
                returnTo: '',
                showResend: true
            });
        }
        resendCooldownMap.set(email, Date.now());

        try {
            const user = await UserModel.findByEmail(email);
            if (user && user.is_verified === false) {
                const { rawToken, tokenHash, expiresAt } = generateEmailVerificationToken();
                await UserModel.patch(user.id, {
                    verification_token_hash: tokenHash,
                    verification_token_expires: expiresAt
                });
                const baseUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
                const verifyUrl = `${baseUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;
                mailService.sendVerificationEmail({ user, verifyUrl })
                    .catch(err => console.error('Resend verification email error:', err.message));
            }
            return res.render('login', {
                error: null,
                success: neutralMsg,
                email,
                returnTo: '',
                showResend: true
            });
        } catch (err) {
            console.error('Resend verification error:', err);
            return res.render('login', {
                error: null,
                success: neutralMsg,
                email,
                returnTo: '',
                showResend: true
            });
        }
    },

    // 🔑 [GET /login] Giriş formunu gösterir
    showLogin: (req, res) => {
        const loggedOut = req.query.logged_out === 'true';
        const resetSuccess = req.query.reset === 'true';
        const verifySent = req.query.verify_sent === 'true';
        const verified = req.query.verified === 'true';
        let success = null;
        if (loggedOut) success = 'You have successfully signed out of your account.';
        if (resetSuccess) success = 'Your password has been updated! You can now sign in with your new password.';
        if (verifySent) success = 'Account created! Please check your email inbox and click the verification link before signing in.';
        if (verified) success = 'Your email has been verified! You can now sign in.';
        res.render('login', {
            error: null,
            success,
            email: req.query.email || '',
            returnTo: req.query.returnTo || '',
            showResend: verifySent
        });
    },

    // 🔒 [GET /forgot-password] Şifremi unuttum formunu gösterir
    showForgotPassword: (req, res) => {
        res.render('forgotPassword', {
            error: null,
            success: null,
            email: req.query.email || ''
        });
    },

    // 📧 [POST /forgot-password] Şifre sıfırlama bağlantısı üretir ve Mailtrap ile gönderir
    processForgotPassword: async (req, res) => {
        const email = (req.body.email || '').trim().toLowerCase();
        if (!email) {
            return res.status(400).render('forgotPassword', {
                error: 'Please enter your registered email address.',
                success: null,
                email: ''
            });
        }

        const neutralMsg = 'If an account exists for that email address, a password reset link has been sent. Please check your inbox (and Spam folder).';
        try {
            const user = await UserModel.findByEmail(email);
            if (user) {
                const resetToken = generateResetToken(user);
                const baseUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
                const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(resetToken)}`;
                await mailService.sendPasswordResetEmail({ user, resetUrl })
                    .catch(err => console.error('Forgot password mail error:', err.message));
            }

            return res.render('forgotPassword', {
                error: null,
                success: neutralMsg,
                email
            });
        } catch (err) {
            console.error('Forgot password error:', err);
            return res.render('forgotPassword', {
                error: null,
                success: neutralMsg,
                email
            });
        }
    },

    // 🔁 [GET /reset-password] Yeni şifre belirleme formunu gösterir
    showResetPassword: (req, res) => {
        const token = req.query.token || '';
        const payload = verifyResetToken(token);
        if (!payload) {
            return res.status(400).render('resetPassword', {
                error: 'This password reset link is invalid or has expired. Please request a new one.',
                token: '',
                email: ''
            });
        }
        return res.render('resetPassword', {
            error: null,
            token,
            email: payload.email
        });
    },

    // ✅ [POST /reset-password] Yeni şifreyi kaydeder
    processResetPassword: async (req, res) => {
        const { token, password, password_confirm } = req.body;
        const payload = verifyResetToken(token);

        if (!payload) {
            return res.status(400).render('resetPassword', {
                error: 'This password reset link is invalid or has expired. Please request a new one.',
                token: '',
                email: ''
            });
        }

        if (!password || password.length < 6) {
            return res.status(400).render('resetPassword', {
                error: 'New password must be at least 6 characters long.',
                token,
                email: payload.email
            });
        }

        if (password !== password_confirm) {
            return res.status(400).render('resetPassword', {
                error: 'Passwords do not match. Please re-type and confirm.',
                token,
                email: payload.email
            });
        }

        try {
            const newHash = hashPassword(password);
            const updatedUser = await UserModel.patch(payload.id, { password_hash: newHash });

            // 📧 Outservice: Şifre değişikliği güvenlik onay maili (non-blocking)
            mailService.sendPasswordChangedEmail(
                updatedUser || { name: payload.email.split('@')[0], email: payload.email }
            ).catch(err => console.error('Password changed email error:', err.message));

            return res.redirect(`/login?reset=true&email=${encodeURIComponent(payload.email)}`);
        } catch (err) {
            console.error('Reset password error:', err);
            return res.status(500).render('resetPassword', {
                error: 'An internal error occurred while updating your password.',
                token,
                email: payload.email
            });
        }
    },

    // 🚀 [POST /login] Giriş doğrulamasını yapar ve cookie/oturum oluşturur
    processLogin: async (req, res) => {
        const { email, password, returnTo } = req.body;

        if (!email || !password) {
            return res.status(400).render('login', {
                error: 'Please enter both your email address and password.',
                success: null,
                email: email || '',
                returnTo: returnTo || ''
            });
        }

        try {
            const user = await UserModel.findByEmail(email.trim());
            const isMatch = user ? verifyPassword(password, user.password_hash) : false;

            if (!user || !isMatch) {
                return res.status(401).render('login', {
                    error: 'Invalid email or password.',
                    success: null,
                    email: email || '',
                    returnTo: returnTo || ''
                });
            }

            if (user.is_verified === false) {
                return res.status(403).render('login', {
                    error: 'Please verify your email first.',
                    success: null,
                    email: user.email,
                    returnTo: returnTo || '',
                    showResend: true
                });
            }

            // Başarılı oturum: Token oluştur ve Cookie'ye yaz
            const token = generateAuthToken(user);
            res.cookie(COOKIE_NAME, token, {
                httpOnly: true,
                maxAge: 7 * 24 * 60 * 60 * 1000,
                sameSite: 'lax'
            });

            // Güvenli returnTo yönlendirmesi (Open Redirect açığını önlemek için sadece yerel yollara izin verilir)
            if (returnTo && returnTo.startsWith('/') && !returnTo.startsWith('//')) {
                return res.redirect(returnTo);
            }

            // Varsayılan: Kullanıcıyı profiline yönlendir
            res.redirect(`/users/${user.id}`);
        } catch (err) {
            console.error('Login process error:', err);
            res.status(500).render('login', {
                error: 'An internal server error occurred while signing in.',
                success: null,
                email: email || ''
            });
        }
    },

    // 🚪 [GET /logout] & [POST /logout] Oturumu sonlandırır
    logout: (req, res) => {
        res.clearCookie(COOKIE_NAME);
        res.redirect('/login?logged_out=true');
    },

    // ⚡ [API REST Endpoint] POST /api/auth/register (JSON)
    apiRegister: async (req, res) => {
        const {
            name,
            email,
            password,
            role,
            department,
            company,
            graduation_year,
            bio,
            phone,
            linkedin_url,
            github_url
        } = req.body;

        if (!name || !email || !password || !department) {
            return res.status(400).json({
                success: false,
                error: 'Missing required registration fields: name, email, password, and department are mandatory.'
            });
        }

        if (password.length < 6) {
            return res.status(400).json({
                success: false,
                error: 'Password must contain at least 6 characters.'
            });
        }

        try {
            const existing = await UserModel.findByEmail(email.trim());
            if (existing) {
                return res.status(409).json({
                    success: false,
                    error: 'A member with this email address already exists.'
                });
            }

            const passwordHash = hashPassword(password);
            const { rawToken, tokenHash, expiresAt } = generateEmailVerificationToken();
            const user = await UserModel.create({
                name: name.trim(),
                email: email.trim().toLowerCase(),
                password_hash: passwordHash,
                role: role === 'Student' ? 'Student' : 'Alumni',
                department: department.trim(),
                company: company || null,
                graduation_year: graduation_year ? parseInt(graduation_year, 10) : null,
                bio: bio || null,
                phone: phone || null,
                linkedin_url: linkedin_url || null,
                github_url: github_url || null,
                is_verified: false,
                verification_token_hash: tokenHash,
                verification_token_expires: expiresAt
            });

            // 📧 Outservice: Doğrulama e-postası gönder (non-blocking)
            const baseUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
            const verifyUrl = `${baseUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;
            mailService.sendVerificationEmail({ user, verifyUrl }).catch(err => console.error('API Verification email error:', err.message));

            // Hassas alanları yanıttan çıkar
            const userSafe = { ...user };
            delete userSafe.password_hash;
            delete userSafe.verification_token_hash;
            delete userSafe.verification_token_expires;

            return res.status(201).json({
                success: true,
                message: 'Member registered successfully. Please verify your email before signing in.',
                verificationRequired: true,
                user: userSafe
            });
        } catch (err) {
            console.error('API Register Error:', err);
            return res.status(500).json({
                success: false,
                error: 'Internal server error while creating member.'
            });
        }
    },

    // ⚡ [API REST Endpoint] POST /api/auth/login (JSON)
    apiLogin: async (req, res) => {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                error: 'Email and password are required.'
            });
        }

        try {
            const user = await UserModel.findByEmail(email.trim());
            const isMatch = user ? verifyPassword(password, user.password_hash) : false;

            if (!user || !isMatch) {
                return res.status(401).json({
                    success: false,
                    error: 'Invalid email or password.'
                });
            }

            if (user.is_verified === false) {
                return res.status(403).json({
                    success: false,
                    error: 'Please verify your email first.'
                });
            }

            const token = generateAuthToken(user);
            const userSafe = { ...user };
            delete userSafe.password_hash;
            delete userSafe.verification_token_hash;
            delete userSafe.verification_token_expires;

            return res.json({
                success: true,
                message: 'Authentication successful.',
                token,
                user: userSafe
            });
        } catch (err) {
            console.error('API Login Error:', err);
            return res.status(500).json({
                success: false,
                error: 'Internal server error during authentication.'
            });
        }
    },

    // 👤 [API REST Endpoint] GET /api/me (Oturum açmış kullanıcıyı hash'siz döner)
    apiMe: async (req, res) => {
        try {
            const user = await UserModel.findById(req.user.id);
            if (!user) {
                return res.status(404).json({ success: false, error: 'User not found.' });
            }
            const userSafe = { ...user };
            delete userSafe.password_hash;
            delete userSafe.verification_token_hash;
            delete userSafe.verification_token_expires;
            return res.json({ success: true, user: userSafe });
        } catch (err) {
            return res.status(500).json({ success: false, error: 'Internal server error.' });
        }
    },

    // ⚡ [API REST Endpoint] POST /api/auth/logout (JSON)
    apiLogout: (req, res) => {
        res.clearCookie(COOKIE_NAME);
        return res.json({
            success: true,
            message: 'Signed out successfully.'
        });
    },

    // Helper: Token çözümleme & şifre yardımcıları
    verifyAuthToken,
    hashPassword,
    verifyPassword,
    COOKIE_NAME
};

module.exports = authController;
