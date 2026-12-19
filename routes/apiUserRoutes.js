// routes/apiUserRoutes.js
// 🎓 MVC Mimarisi - RESTful API Rotaları (JSON)

const express = require('express');
const router = express.Router();
const ApiUserController = require('../controllers/apiUserController');
const { requireAuth, requireAdmin, requireAlumniOrAdmin, requireSelfOrAdmin } = require('../middlewares/authMiddleware');
const { validate, jobPostingRules } = require('../middlewares/validate');

// GET /api/users -> Tüm kullanıcıları JSON olarak listele
router.get('/', ApiUserController.getAll);

// GET /api/users/:id -> Belirli bir kullanıcıyı JSON olarak getir
router.get('/:id', ApiUserController.getById);

// POST /api/users -> Yeni kullanıcı ekle (Sadece Admin; normal kayıt /api/auth/register üzerinden yapılır)
router.post('/', requireAuth, requireAdmin, ApiUserController.create);

// PUT /api/users/:id -> Kullanıcıyı tamamen güncelle (Kendi profili veya Admin)
router.put('/:id', requireAuth, requireSelfOrAdmin('id'), ApiUserController.update);

// PATCH /api/users/:id -> Kullanıcıyı kısmen güncelle (Kendi profili veya Admin)
router.patch('/:id', requireAuth, requireSelfOrAdmin('id'), ApiUserController.patch);

// DELETE /api/users/:id -> Kullanıcıyı sil (Sadece Admin)
router.delete('/:id', requireAuth, requireAdmin, ApiUserController.delete);

// ==========================================
// 🔗 NESTED ROTALAR (İÇ İÇE GEÇMİŞ ROTALAR)
// ==========================================

const UserModel = require('../models/userModel');
const apiJobPostingController = require('../controllers/apiJobPostingController');
const AnnouncementModel = require('../models/announcementModel');

// 💼 [NESTED M:N] GET /api/users/:id/jobs -> User (m) <--- application ---> (n) Job-Postings
// 🎓 Tahtadaki Mantık: User ile Job-Postings doğrudan bağlı DEĞİLDİR, application üzerinden bağlıdır.
router.get('/:id/jobs', async (req, res) => {
    try {
        const user = await UserModel.findById(req.params.id);
        if (!user) {
            return res.status(404).json({
                success: false,
                message: `Hata: ${req.params.id} ID numaralı kullanıcı bulunamadı!`
            });
        }

        const jobs = await UserModel.getAppliedJobs(req.params.id);
        res.json({
            success: true,
            user_id: Number(req.params.id),
            relationship: "m:n through application",
            count: jobs.length,
            data: jobs
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// 💼 [NESTED] GET /api/users/:id/posted-jobs -> Kullanıcının yayınladığı ilanlar
router.get('/:id/posted-jobs', apiJobPostingController.getByUser);
router.post('/:id/posted-jobs', requireAuth, requireAlumniOrAdmin, requireSelfOrAdmin('id'), validate(jobPostingRules), apiJobPostingController.createForUser);

// 📢 [NESTED] GET /api/users/:id/announcements -> Belirli bir kullanıcının yazdığı duyuruları listele
router.get('/:id/announcements', async (req, res) => {
    try {
        const announcements = await AnnouncementModel.findByAuthor(req.params.id);
        res.json({
            success: true,
            user_id: Number(req.params.id),
            count: announcements.length,
            data: announcements
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// 📝 [NESTED] GET /api/users/:id/applications -> Belirli bir kullanıcının yaptığı başvuruları listele
const apiApplicationController = require('../controllers/apiApplicationController');
router.get('/:id/applications', apiApplicationController.getByUser);

module.exports = router;
