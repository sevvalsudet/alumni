require('dotenv').config();
const fs = require('fs');
const path = require('path');

// Bootstrap persistent storage volumes (Coolify / Docker) before models load
(function bootstrapPersistentStorage() {
    try {
        const dataDir = path.join(__dirname, 'data');
        const seedTarget = path.join(dataDir, 'seedData.json');
        const seedDefault = path.join(__dirname, 'config', 'seedData.default.json');
        fs.mkdirSync(dataDir, { recursive: true });
        if (!fs.existsSync(seedTarget) && fs.existsSync(seedDefault)) {
            fs.copyFileSync(seedDefault, seedTarget);
            console.log('Initialized persistent volume with default seedData.json');
        }

        const avatarsTargetDir = path.join(__dirname, 'public', 'uploads', 'avatars');
        const avatarsDefaultDir = path.join(__dirname, 'config', 'default-uploads', 'avatars');
        fs.mkdirSync(avatarsTargetDir, { recursive: true });
        if (fs.existsSync(avatarsDefaultDir)) {
            const defaultFiles = fs.readdirSync(avatarsDefaultDir);
            defaultFiles.forEach(file => {
                const dest = path.join(avatarsTargetDir, file);
                if (!fs.existsSync(dest)) {
                    fs.copyFileSync(path.join(avatarsDefaultDir, file), dest);
                }
            });
        }
    } catch (err) {
        console.warn('Persistent storage bootstrap warning:', err.message);
    }
})();

const express = require('express');
const swaggerUi = require('swagger-ui-express');
const userRoutes = require('./routes/userRoutes');
const apiUserRoutes = require('./routes/apiUserRoutes');
const announcementRoutes = require('./routes/announcementRoutes');
const apiAnnouncementRoutes = require('./routes/apiAnnouncementRoutes');
const jobPostingRoutes = require('./routes/jobPostingRoutes');
const apiJobPostingRoutes = require('./routes/apiJobPostingRoutes');
const applicationRoutes = require('./routes/applicationRoutes');
const apiApplicationRoutes = require('./routes/apiApplicationRoutes');
const app = express();
const PORT = process.env.PORT || 3000;

// 🎓 MVC Mimarisi - View Katmanı (EJS View Engine) Ayarları
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));

// Gelen JSON ve HTML Form verilerini (body) okuyabilmek için middleware'ler
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

// 🍪 [COOKIE PARSER & AUTH SESSION] Çerezleri okur ve oturum bilgilerini EJS görünümlerine aktarır
const cookieParser = require('cookie-parser');
app.use(cookieParser());

const {
    sessionMiddleware,
    requireAuth,
    requireGuest,
    requireRole,
    requireAdmin,
    requireAlumniOrAdmin,
    requireStudentOrAdmin,
    requireSelfOrAdmin
} = require('./middlewares/authMiddleware');
app.use(sessionMiddleware);

// 📋 [LOGGER MIDDLEWARE] Terminale her isteğin logunu yazar (time, method, route, res. type, duration)
const logger = require('./middlewares/logger');
app.use(logger);


// ==========================================
// 🎓 TAHTADAKİ 6 ROTA (ROUTES)
// ==========================================

// ① GET /ok -> Sunucunun çalıştığını test eden rota ("ok" döner)
// (Not: 5. maddede '/' ana sayfa yapıldığı için bu testi '/ok' olarak da yapabilirsiniz)
app.get('/ok', (req, res) => {
    res.send('ok');
});

// ② GET /hello -> Ekrana "Hello, World!" yazdırır
app.get('/hello', (req, res) => {
    res.send('Hello, World!');
});

// ③ GET /hello/{name} -> Dinamik isim parametresi alır
// Örnek test: http://localhost:3000/hello/emre veya http://localhost:3000/hello/sevval
app.get('/hello/:name', (req, res) => {
    const name = req.params.name;
    res.send(`Hello, ${name}!`);
});

// ④ GET /sum/{number1}/{number2} -> URL'den gelen iki sayıyı toplar
// Örnek test: http://localhost:3000/sum/5/10 -> Ekranda 15 yazar
app.get('/sum/:number1/:number2', (req, res) => {
    const num1 = Number(req.params.number1);
    const num2 = Number(req.params.number2);
    const result = num1 + num2;
    res.send(`Sonuç: ${result}`);
});

// ⑤ GET / -> Ana Sayfa (Main Dashboard — gerçek Alumni liderleriyle)
app.get('/', async (req, res) => {
    try {
        const allUsers = await require('./models/userModel').findAll();
        const alumniUsers = allUsers.filter(u => u.role === 'Alumni');
        const featured = alumniUsers.filter(u => u.featured);
        const others = alumniUsers.filter(u => !u.featured && u.company);
        const featuredAlumni = [...featured, ...others].slice(0, 8);
        res.render('index', { featuredAlumni });
    } catch (err) {
        res.render('index', { featuredAlumni: [] });
    }
});

// ⑥ GET /about -> Hakkımızda Sayfası (About View)
app.get('/about', (req, res) => {
    res.render('about');
});

// 📝 Authentication, Registration & Session Rotaları (Web UI & REST API)
const authController = require('./controllers/authController');
app.get('/register', requireGuest, authController.showRegister);
app.post('/register', requireGuest, authController.processRegister);
app.get('/login', requireGuest, authController.showLogin);
app.post('/login', requireGuest, authController.processLogin);
app.get('/forgot-password', requireGuest, authController.showForgotPassword);
app.post('/forgot-password', requireGuest, authController.processForgotPassword);
app.get('/reset-password', requireGuest, authController.showResetPassword);
app.post('/reset-password', requireGuest, authController.processResetPassword);
app.get('/logout', authController.logout);
app.post('/logout', authController.logout);

// 👤 Kişisel Profil Kısayolları (User-Specific Profile Shortcuts)
app.get('/profile', requireAuth, (req, res) => res.redirect(`/users/${req.user.id}`));
app.get('/me', requireAuth, (req, res) => res.redirect(`/users/${req.user.id}`));

// ⚡ REST API Auth Endpoints
app.post('/api/auth/register', authController.apiRegister);
app.post('/api/auth/login', authController.apiLogin);
app.post('/api/login', authController.apiLogin);
app.post('/api/auth/logout', authController.apiLogout);
app.get('/api/me', requireAuth, authController.apiMe);

// E-posta doğrulama & tekrar gönderme rotaları
app.get('/verify-email', authController.verifyEmail);
app.post('/resend-verification', authController.resendVerification);

const mailService = require('./services/mailService');

// ⑦ GET /api/health -> Uptime ve servis kontrolleri (harici kontrol başarısızsa 503)
app.get('/api/health', async (req, res) => {
    const checks = {
        storage: 'ok',
        database: 'fallback',
        mail: mailService.isConfigured() ? 'configured' : 'not_configured',
        gemini: process.env.GEMINI_API_KEY ? 'configured' : 'not_configured'
    };

    let healthy = true;

    // Veritabanı kontrolü (DB_HOST açıkça tanımlıysa ping at)
    if (process.env.DB_HOST && process.env.DB_HOST !== 'localhost') {
        try {
            const { pool } = require('./config/db');
            await pool.query('SELECT 1');
            checks.database = 'ok';
        } catch (err) {
            checks.database = 'error';
            if (process.env.DB_REQUIRED === 'true') healthy = false;
        }
    }

    // İsteğe bağlı canlı SMTP kontrolü (?deep=true veya HEALTH_CHECK_MAIL=true)
    if ((req.query.deep === 'true' || process.env.HEALTH_CHECK_MAIL === 'true') && mailService.isConfigured()) {
        const mailCheck = await mailService.verifyConnection();
        checks.mail = mailCheck.ok ? 'ok' : 'error';
        if (!mailCheck.ok) healthy = false;
    }

    const statusCode = healthy ? 200 : 503;
    return res.status(statusCode).json({
        status: healthy ? 'ok' : 'degraded',
        uptime: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
        checks
    });
});

// 📧 [OUTSERVICE: MAIL] POST /api/mail/test -> Admin-only Mailtrap canlı test uç noktası
app.post('/api/mail/test', requireAuth, requireAdmin, async (req, res) => {
    const to = (req.body && req.body.to) || (req.user && req.user.email);
    const subject = (req.body && req.body.subject) || 'Alumni Platform — Live Mailtrap Test';
    const message = (req.body && req.body.message) || 'Mailtrap Live Sending outservice is active and operational.';

    const result = await mailService.sendMail({
        to,
        subject,
        text: message,
        html: `<h2>🎓 Alumni Platform</h2><p>${message}</p>`
    });

    if (!result.sent) {
        return res.status(result.skipped ? 503 : 500).json({ success: false, ...result });
    }
    return res.json({ success: true, to, ...result });
});

// 🤖 [OUTSERVICE: GEMINI AI] İlan–Profil Uyum Analizi, Mülakat Soruları, Sohbet ve Mesaj Taslakları
const geminiService = require('./services/geminiService');
const githubService = require('./services/githubService');
const pdfService = require('./services/pdfService');

// Live GitHub Developer Summary API (for Member Profiles)
app.get('/api/users/:id/github', async (req, res) => {
    try {
        const user = await UserModel.findById(req.params.id);
        if (!user) return res.status(404).json({ success: false, error: 'Member not found.' });
        if (!user.github_url) return res.json({ success: true, available: false });

        const summary = await githubService.fetchGitHubProfileSummary(user.github_url);
        return res.json({ success: true, ...summary });
    } catch (err) {
        console.error('🐙 [GitHubService] error:', err.message);
        return res.status(502).json({ success: false, available: false, error: err.message });
    }
});

// Download Member CV as PDF (PDFKit with Unicode Turkish font support)
app.get('/users/:id/cv.pdf', async (req, res) => {
    try {
        const user = await UserModel.findById(req.params.id);
        if (!user) return res.status(404).render('404', { url: req.originalUrl, method: 'GET' });

        const [postedJobs, announcements] = await Promise.all([
            UserModel.getJobPostings(user.id).catch(() => []),
            UserModel.getAnnouncements(user.id).catch(() => [])
        ]);

        pdfService.streamUserCvPdf(res, { user, postedJobs, announcements });
    } catch (err) {
        console.error('📄 [PdfService] error:', err.message);
        res.status(500).render('500', { error: err });
    }
});
const JobPostingModel = require('./models/jobPostingModel');
const UserModel = require('./models/userModel');
const AnnouncementModel = require('./models/announcementModel');

app.post('/api/jobs/:id/ai-match', requireAuth, async (req, res) => {
    try {
        const [job, user] = await Promise.all([
            JobPostingModel.findById(req.params.id),
            UserModel.findById(req.user.id)
        ]);
        if (!job) return res.status(404).json({ success: false, error: 'Job posting not found.' });
        if (!user) return res.status(404).json({ success: false, error: 'User profile not found.' });

        const analysis = await geminiService.analyzeJobMatch({ user, job });
        return res.json({ success: true, analysis });
    } catch (err) {
        console.error('🤖 [GeminiService] ai-match error:', err.message);
        return res.status(502).json({ success: false, error: err.message });
    }
});

app.post('/api/jobs/:id/ai-interview', async (req, res) => {
    try {
        const job = await JobPostingModel.findById(req.params.id);
        if (!job) return res.status(404).json({ success: false, error: 'Job posting not found.' });

        const prep = await geminiService.generateInterviewQuestions({ job });
        return res.json({ success: true, ...prep });
    } catch (err) {
        console.error('🤖 [GeminiService] ai-interview error:', err.message);
        return res.status(502).json({ success: false, error: err.message });
    }
});

app.post('/api/jobs/:id/ai-cover-letter', requireAuth, async (req, res) => {
    try {
        const [job, user] = await Promise.all([
            JobPostingModel.findById(req.params.id),
            UserModel.findById(req.user.id)
        ]);
        if (!job) return res.status(404).json({ success: false, error: 'Job posting not found.' });
        if (!user) return res.status(404).json({ success: false, error: 'User profile not found.' });

        const tone = (req.body && req.body.tone) ? String(req.body.tone) : 'professional';
        const draft = await geminiService.generateCoverLetter({ user, job, tone });
        return res.json({ success: true, ...draft });
    } catch (err) {
        console.error('🤖 [GeminiService] ai-cover-letter error:', err.message);
        return res.status(502).json({ success: false, error: err.message });
    }
});

app.post('/api/users/:id/ai-outreach', async (req, res) => {
    try {
        const [targetUser, sender] = await Promise.all([
            UserModel.findById(req.params.id),
            req.user ? UserModel.findById(req.user.id) : Promise.resolve(null)
        ]);
        if (!targetUser) return res.status(404).json({ success: false, error: 'Member profile not found.' });

        const draft = await geminiService.generateNetworkingMessage({ sender, targetUser });
        return res.json({ success: true, ...draft });
    } catch (err) {
        console.error('🤖 [GeminiService] ai-outreach error:', err.message);
        return res.status(502).json({ success: false, error: err.message });
    }
});

app.post('/api/announcements/:id/ai-summary', async (req, res) => {
    try {
        const announcement = await AnnouncementModel.findById(req.params.id);
        if (!announcement) return res.status(404).json({ success: false, error: 'Announcement not found.' });

        const summary = await geminiService.summarizeAnnouncement({ announcement });
        return res.json({ success: true, summary });
    } catch (err) {
        console.error('🤖 [GeminiService] ai-summary error:', err.message);
        return res.status(502).json({ success: false, error: err.message });
    }
});

app.post('/api/ai/announcement-draft', requireAuth, requireAdmin, async (req, res) => {
    try {
        const topic = (req.body && req.body.topic || '').trim();
        const category = (req.body && req.body.category || 'General').trim();
        if (!topic) return res.status(400).json({ success: false, error: 'Please enter a topic for the announcement.' });

        const draft = await geminiService.draftAdminAnnouncement({ topic, category });
        return res.json({ success: true, draft });
    } catch (err) {
        console.error('🤖 [GeminiService] ai-announcement-draft error:', err.message);
        return res.status(502).json({ success: false, error: err.message });
    }
});

app.post('/api/ai/generate-bio', requireAuth, async (req, res) => {
    try {
        const { name, role, department, graduation_year, company, job_title, open_to_mentoring } = req.body || {};
        const result = await geminiService.generateProfileBio({
            name: name || req.user.name,
            role: role || req.user.role,
            department,
            graduation_year,
            company,
            job_title,
            open_to_mentoring: Boolean(open_to_mentoring)
        });
        return res.json({ success: true, bio: result.bio });
    } catch (err) {
        console.error('🤖 [GeminiService] ai-generate-bio error:', err.message);
        return res.status(502).json({ success: false, error: err.message });
    }
});

app.post('/api/jobs/:id/ai-skill-gap', requireAuth, async (req, res) => {
    try {
        const [job, user] = await Promise.all([
            JobPostingModel.findById(req.params.id),
            UserModel.findById(req.user.id)
        ]);
        if (!job) return res.status(404).json({ success: false, error: 'Job posting not found.' });
        if (!user) return res.status(404).json({ success: false, error: 'User profile not found.' });

        const resumeText = (req.body && req.body.resumeText) ? String(req.body.resumeText) : '';
        const analysis = await geminiService.analyzeSkillGap({ user, job, resumeText });
        return res.json({ success: true, analysis, jobTitle: job.title, company: job.company });
    } catch (err) {
        console.error('🤖 [GeminiService] ai-skill-gap error:', err.message);
        return res.status(502).json({ success: false, error: err.message });
    }
});

app.post('/api/ai/ask', async (req, res) => {
    try {
        const question = (req.body && req.body.question || '').trim();
        const history = Array.isArray(req.body && req.body.history) ? req.body.history.slice(-6) : [];
        if (!question) {
            return res.status(400).json({ success: false, error: 'Please enter a question.' });
        }
        const [allJobs, allUsers, allAnnouncements, user] = await Promise.all([
            JobPostingModel.findAll(),
            UserModel.findAll(),
            AnnouncementModel.findAll(),
            req.user ? UserModel.findById(req.user.id) : Promise.resolve(null)
        ]);
        const approvedJobs = (allJobs || []).filter(j => (!j.approval_status || j.approval_status === 'Approved') && j.is_active !== false);
        const approvedAnnouncements = (allAnnouncements || []).filter(a => !a.approval_status || a.approval_status === 'Approved');

        const reply = await geminiService.askCareerAssistant({
            question,
            history,
            user,
            jobs: approvedJobs,
            members: allUsers || [],
            announcements: approvedAnnouncements
        });

        const recommendedJobs = (reply.recommendedJobIds || [])
            .map(id => approvedJobs.find(j => j.id === Number(id)))
            .filter(Boolean)
            .map(j => ({ id: j.id, title: j.title, company: j.company }));

        const recommendedUsers = (reply.recommendedUserIds || [])
            .map(id => (allUsers || []).find(u => u.id === Number(id)))
            .filter(Boolean)
            .map(u => ({ id: u.id, name: u.name, company: u.company || '', role: u.role }));

        const recommendedAnnouncements = (reply.recommendedAnnouncementIds || [])
            .map(id => approvedAnnouncements.find(a => a.id === Number(id)))
            .filter(Boolean)
            .map(a => ({ id: a.id, title: a.title }));

        return res.json({
            success: true,
            answer: reply.answer,
            recommendedJobs,
            recommendedUsers,
            recommendedAnnouncements
        });
    } catch (err) {
        console.error('🤖 [GeminiService] ai-ask error:', err.message);
        return res.status(502).json({ success: false, error: err.message });
    }
});

// 🛡️ [ALUMNI & ADMIN GOVERNANCE PANEL] Veri ve Rol Yönetim Paneli
const panelController = require('./controllers/panelController');
app.get('/panel', requireAuth, requireAdmin, panelController.showPanel);
app.post('/panel/users/:id/role', requireAuth, requireAdmin, panelController.updateUserRole);
app.post('/panel/users/:id/delete', requireAuth, requireAdmin, panelController.deleteUser);
app.post('/panel/jobs/:id/toggle', requireAuth, requireAdmin, panelController.toggleJobStatus);
app.post('/panel/jobs/:id/approve', requireAuth, requireAdmin, panelController.approveJob);
app.post('/panel/jobs/:id/reject', requireAuth, requireAdmin, panelController.rejectJob);
app.post('/panel/jobs/:id/delete', requireAuth, requireAdmin, panelController.deleteJob);
app.post('/panel/applications/:id/status', requireAuth, requireAdmin, panelController.updateApplicationStatus);
app.post('/panel/applications/:id/delete', requireAuth, requireAdmin, panelController.deleteApplication);
app.post('/panel/announcements', requireAuth, requireAdmin, panelController.createAnnouncement);
app.post('/panel/announcements/:id/approve', requireAuth, requireAdmin, panelController.approveAnnouncement);
app.post('/panel/announcements/:id/reject', requireAuth, requireAdmin, panelController.rejectAnnouncement);
app.post('/panel/announcements/:id/delete', requireAuth, requireAdmin, panelController.deleteAnnouncement);
app.get('/api/panel/stats', requireAuth, requireAdmin, panelController.apiStats);

// ==========================================
// 💡 HOCANIN BAHSETTİĞİ MANTIK: URL/users vs URL/api/...
// ==========================================

// ==========================================
// 💡 MVC ROUTER KATMANI (MODÜLER ROTALAR)
// ==========================================

// 🌐 1. Web UI Rotaları (HTML Views) -> routes/userRoutes.js
app.use('/users', userRoutes);

// ⚡ 2. RESTful API Rotaları (JSON) -> routes/apiUserRoutes.js
app.use('/api/users', apiUserRoutes);

// 📢 3. Announcements Web UI Rotaları (HTML Views) -> routes/announcementRoutes.js
app.use('/announcements', announcementRoutes);

// ⚡ 4. Announcements RESTful API Rotaları (JSON) -> routes/apiAnnouncementRoutes.js
app.use('/api/announcements', apiAnnouncementRoutes);

// 💼 5. Job Postings Web UI Rotaları (Direct) -> routes/jobPostingRoutes.js
app.use('/jobs', jobPostingRoutes);

// ⚡ 6. Job Postings RESTful API Rotaları (Direct) -> routes/apiJobPostingRoutes.js
app.use('/api/jobs', apiJobPostingRoutes);

// 📝 7. Applications Web UI Rotaları (Direct) -> routes/applicationRoutes.js
app.use('/applications', applicationRoutes);

// ⚡ 8. Applications RESTful API Rotaları (Direct) -> routes/apiApplicationRoutes.js
app.use('/api/applications', apiApplicationRoutes);



// ==========================================
// 📖 SWAGGER / OPENAPI DOKÜMANTASYONU (GET /api/swagger)
// ==========================================
const swaggerDocument = {
    openapi: "3.0.0",
    info: {
        title: "🎓 Alumni Tracking System API",
        version: "1.0.0",
        description: "Alumni Tracking projesi için interaktif RESTful API dokümantasyonu."
    },
    servers: [
        {
            url: "http://localhost:3000",
            description: "Yerel Geliştirme Sunucusu (Local Server)"
        }
    ],
    paths: {
        "/api/health": {
            get: {
                summary: "Sunucu Sağlık Kontrolü (Health Check)",
                description: "Sunucunun ayakta olup olmadığını JSON olarak döner.",
                responses: {
                    "200": {
                        description: "Sunucu sağlıklı çalışıyor"
                    }
                }
            }
        },
        "/api/users": {
            get: {
                summary: "Tüm Kullanıcıları Listele (List All Users)",
                description: "Sistemde kayıtlı tüm mezun ve öğrencileri döner.",
                responses: {
                    "200": {
                        description: "Kullanıcı listesi başarıyla getirildi"
                    }
                }
            },
            post: {
                summary: "Yeni Kullanıcı Ekle (Create User)",
                description: "Sisteme yeni bir mezun veya öğrenci ekler.",
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                required: ["name", "role"],
                                properties: {
                                    name: { type: "string", example: "Büşra Çelik" },
                                    role: { type: "string", example: "Alumni" },
                                    department: { type: "string", example: "Software Engineering" },
                                    company: { type: "string", example: "Amazon" }
                                }
                            }
                        }
                    }
                },
                responses: {
                    "201": {
                        description: "Kullanıcı başarıyla oluşturuldu"
                    },
                    "400": {
                        description: "Eksik parametre hatası"
                    }
                }
            }
        },
        "/api/users/{id}": {
            get: {
                summary: "Belirli Kullanıcıyı Getir (Get User by ID)",
                parameters: [
                    {
                        name: "id",
                        in: "path",
                        required: true,
                        schema: { type: "integer" },
                        example: 1
                    }
                ],
                responses: {
                    "200": { description: "Kullanıcı bulundu" },
                    "404": { description: "Kullanıcı bulunamadı" }
                }
            },
            put: {
                summary: "Kullanıcıyı Tamamen Güncelle (Full Update - PUT)",
                parameters: [
                    {
                        name: "id",
                        in: "path",
                        required: true,
                        schema: { type: "integer" },
                        example: 1
                    }
                ],
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                properties: {
                                    name: { type: "string", example: "Şevval Sude Top" },
                                    role: { type: "string", example: "Senior Engineer" },
                                    department: { type: "string", example: "Computer Engineering" },
                                    company: { type: "string", example: "Google" }
                                }
                            }
                        }
                    }
                },
                responses: {
                    "200": { description: "Kullanıcı güncellendi" },
                    "404": { description: "Kullanıcı bulunamadı" }
                }
            },
            patch: {
                summary: "Kullanıcıyı Kısmen Güncelle (Partial Update - PATCH)",
                parameters: [
                    {
                        name: "id",
                        in: "path",
                        required: true,
                        schema: { type: "integer" },
                        example: 2
                    }
                ],
                requestBody: {
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                properties: {
                                    company: { type: "string", example: "Apple" }
                                }
                            }
                        }
                    }
                },
                responses: {
                    "200": { description: "Kullanıcı kısmen güncellendi" },
                    "404": { description: "Kullanıcı bulunamadı" }
                }
            },
            delete: {
                summary: "Kullanıcıyı Sil (Delete User)",
                parameters: [
                    {
                        name: "id",
                        in: "path",
                        required: true,
                        schema: { type: "integer" },
                        example: 2
                    }
                ],
                responses: {
                    "200": { description: "Kullanıcı başarıyla silindi" },
                    "404": { description: "Kullanıcı bulunamadı" }
                }
            }
        },
        "/api/announcements": {
            get: {
                summary: "Tüm Duyuruları Listele (List All Announcements)",
                description: "Sistemde kayıtlı tüm duyuruları döner.",
                responses: {
                    "200": { description: "Duyuru listesi başarıyla getirildi" }
                }
            },
            post: {
                summary: "Yeni Duyuru Ekle (Create Announcement)",
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                required: ["title", "content"],
                                properties: {
                                    title: { type: "string", example: "Yıllık Mezunlar Buluşması" },
                                    content: { type: "string", example: "2024 yılı mezun buluşması Aralık ayında yapılacaktır." },
                                    author: { type: "string", example: "Admin" },
                                    date: { type: "string", example: "2024-12-01" },
                                    category: { type: "string", example: "Event" }
                                }
                            }
                        }
                    }
                },
                responses: {
                    "201": { description: "Duyuru başarıyla oluşturuldu" },
                    "400": { description: "Eksik parametre hatası" }
                }
            }
        },
        "/api/announcements/{id}": {
            get: {
                summary: "Belirli Duyuruyu Getir (Get Announcement by ID)",
                parameters: [
                    { name: "id", in: "path", required: true, schema: { type: "integer" }, example: 1 }
                ],
                responses: {
                    "200": { description: "Duyuru bulundu" },
                    "404": { description: "Duyuru bulunamadı" }
                }
            },
            put: {
                summary: "Duyuruyu Tamamen Güncelle (Full Update - PUT)",
                parameters: [
                    { name: "id", in: "path", required: true, schema: { type: "integer" }, example: 1 }
                ],
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                properties: {
                                    title: { type: "string", example: "Güncellenen Duyuru" },
                                    content: { type: "string", example: "Güncel içerik..." },
                                    author: { type: "string", example: "Admin" },
                                    date: { type: "string", example: "2024-12-15" },
                                    category: { type: "string", example: "General" }
                                }
                            }
                        }
                    }
                },
                responses: {
                    "200": { description: "Duyuru güncellendi" },
                    "404": { description: "Duyuru bulunamadı" }
                }
            },
            patch: {
                summary: "Duyuruyu Kısmen Güncelle (Partial Update - PATCH)",
                parameters: [
                    { name: "id", in: "path", required: true, schema: { type: "integer" }, example: 1 }
                ],
                requestBody: {
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                properties: {
                                    category: { type: "string", example: "Career" }
                                }
                            }
                        }
                    }
                },
                responses: {
                    "200": { description: "Duyuru kısmen güncellendi" },
                    "404": { description: "Duyuru bulunamadı" }
                }
            },
            delete: {
                summary: "Duyuruyu Sil (Delete Announcement)",
                parameters: [
                    { name: "id", in: "path", required: true, schema: { type: "integer" }, example: 1 }
                ],
                responses: {
                    "200": { description: "Duyuru başarıyla silindi" },
                    "404": { description: "Duyuru bulunamadı" }
                }
            }
        },
        "/api/applications": {
            get: {
                summary: "Tüm Başvuruları Listele (List All Applications)",
                description: "Sistemde kayıtlı tüm iş başvurularını döner.",
                responses: {
                    "200": { description: "Başvuru listesi başarıyla getirildi" }
                }
            },
            post: {
                summary: "Yeni Başvuru Oluştur (Create Application)",
                description: "Bir iş ilanına yeni bir başvuru kaydeder.",
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                required: ["job_id", "user_id"],
                                properties: {
                                    job_id: { type: "integer", example: 1 },
                                    user_id: { type: "integer", example: 2 },
                                    resume_url: { type: "string", example: "https://example.com/cv.pdf" },
                                    cover_letter: { type: "string", example: "Pozisyona başvurmaktan heyecan duyuyorum." },
                                    status: { type: "string", example: "Pending" }
                                }
                            }
                        }
                    }
                },
                responses: {
                    "201": { description: "Başvuru başarıyla oluşturuldu" },
                    "400": { description: "Eksik parametre hatası" }
                }
            }
        },
        "/api/applications/{id}": {
            get: {
                summary: "Belirli Başvuruyu Getir (Get Application by ID)",
                parameters: [
                    { name: "id", in: "path", required: true, schema: { type: "integer" }, example: 1 }
                ],
                responses: {
                    "200": { description: "Başvuru bulundu" },
                    "404": { description: "Başvuru bulunamadı" }
                }
            },
            patch: {
                summary: "Başvuru Durumunu Güncelle (Update Status - PATCH)",
                parameters: [
                    { name: "id", in: "path", required: true, schema: { type: "integer" }, example: 1 }
                ],
                requestBody: {
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                properties: {
                                    status: { type: "string", example: "Interviewing" }
                                }
                            }
                        }
                    }
                },
                responses: {
                    "200": { description: "Başvuru güncellendi" },
                    "404": { description: "Başvuru bulunamadı" }
                }
            },
            delete: {
                summary: "Başvuruyu Sil (Delete Application)",
                parameters: [
                    { name: "id", in: "path", required: true, schema: { type: "integer" }, example: 1 }
                ],
                responses: {
                    "200": { description: "Başvuru başarıyla silindi" },
                    "404": { description: "Başvuru bulunamadı" }
                }
            }
        }
    }
};

// Swagger Arayüzü: /api/swagger ve /api/docs üzerinden erişilebilir
app.use('/api/swagger', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

// Swagger JSON verisi: /api/swagger.json
app.get('/api/swagger.json', (req, res) => {
    res.json(swaggerDocument);
});

// 🧪 [TEST ROUTE: 5xx Guardian Testi] Kasıtlı olarak 500 hatası fırlatan test rotaları
app.get('/api/trigger-error', (req, res, next) => {
    next(new Error("Test 500 Hatası: Veritabanı sorgusu zaman aşımına uğradı!"));
});
app.get('/trigger-error', (req, res, next) => {
    next(new Error("Test 500 Hatası: Beklenmeyen sistem arızası simüle edildi."));
});

// 🌐 [GENERIC 404 ROUTE] Genel 404 hata sayfası rotası
app.get('/404', (req, res) => {
    res.status(404).render('404', {
        url: req.query.from || req.originalUrl,
        method: req.query.method || 'GET'
    });
});

// 🛡️ [404 GUARDIAN MIDDLEWARE] Eşleşmeyen tüm rotaları yakalar (API için JSON, Web için /404'e redirect eder)
const notFoundGuardian = require('./middlewares/notFoundGuardian');
app.use(notFoundGuardian);

// 🛡️⚡ [5XX GUARDIAN MIDDLEWARE] Tüm sunucu/kodlama hatalarını yakalar (Crash önler, API için JSON 500, Web için 500.ejs döner)
const serverErrorGuardian = require('./middlewares/serverErrorGuardian');
app.use(serverErrorGuardian);

// Sunucuyu 3000 portunda dinlemeye başlat
app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Sunucu çalışıyor: http://0.0.0.0:${PORT}`);
    console.log(`📖 Swagger Dokümantasyonu: http://localhost:${PORT}/api/swagger`);
});


