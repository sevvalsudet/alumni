// controllers/apiJobPostingController.js
// 🎓 MVC - REST API Controller for Job Postings (JSON)

const JobPostingModel = require('../models/jobPostingModel');

const apiJobPostingController = {
    // 📖 [DIRECT ROUTE: GET /api/jobs] Tüm iş ilanlarını getir (filtreleme destekler)
    getAll: async (req, res) => {
        try {
            const filters = {};
            if (req.query.is_active !== undefined) {
                filters.is_active = req.query.is_active === 'true' || req.query.is_active === '1';
            }
            if (req.query.employment_type) {
                filters.employment_type = req.query.employment_type;
            }
            if (req.query.experience_level) {
                filters.experience_level = req.query.experience_level;
            }

            const jobs = await JobPostingModel.findAll(filters);
            res.json({
                success: true,
                count: jobs.length,
                data: jobs
            });
        } catch (err) {
            res.status(500).json({ success: false, message: err.message });
        }
    },

    // 🔍 [DIRECT ROUTE: GET /api/jobs/:id] ID'ye göre iş ilanı detayını getir (Destekler: ?include=users)
    getById: async (req, res) => {
        try {
            const job = await JobPostingModel.findById(req.params.id);
            if (!job) {
                return res.status(404).json({
                    success: false,
                    message: `Hata: ${req.params.id} ID numaralı iş ilanı bulunamadı!`
                });
            }
            if (req.query.include === 'users' || req.query.include === 'applicants') {
                const applicants = await JobPostingModel.getApplicants(req.params.id);
                return res.json({
                    success: true,
                    data: {
                        ...job,
                        applicants
                    }
                });
            }
            res.json({ success: true, data: job });
        } catch (err) {
            res.status(500).json({ success: false, message: err.message });
        }
    },

    // ➕ [DIRECT ROUTE: POST /api/jobs] Yeni iş ilanı oluştur (Admin değilse başkası adına açılamaz)
    create: async (req, res) => {
        try {
            const { title, company, location, description, posted_by } = req.body;
            const isAdmin = req.user && req.user.role === 'Admin';

            if (!isAdmin && posted_by !== undefined && Number(posted_by) !== Number(req.user.id)) {
                return res.status(403).json({
                    success: false,
                    error: 'Forbidden: You cannot publish a job posting on behalf of another user.'
                });
            }

            if (!title || !company || !location || !description) {
                return res.status(400).json({
                    success: false,
                    message: "Hata: 'title', 'company', 'location' ve 'description' alanları zorunludur!"
                });
            }

            const payload = {
                ...req.body,
                posted_by: isAdmin && posted_by ? Number(posted_by) : Number(req.user.id)
            };

            const newJob = await JobPostingModel.create(payload);
            res.status(201).json({
                success: true,
                message: "İş ilanı başarıyla oluşturuldu!",
                data: newJob
            });
        } catch (err) {
            res.status(500).json({ success: false, message: err.message });
        }
    },

    // ✏️ [DIRECT ROUTE: PUT /api/jobs/:id] İlanı tamamen güncelle (Sadece sahibi veya Admin)
    update: async (req, res) => {
        try {
            const existing = await JobPostingModel.findById(req.params.id);
            if (!existing) {
                return res.status(404).json({
                    success: false,
                    message: `Hata: ${req.params.id} ID numaralı iş ilanı bulunamadı!`
                });
            }
            const isAdmin = req.user && req.user.role === 'Admin';
            if (!isAdmin && Number(existing.posted_by) !== Number(req.user.id)) {
                return res.status(403).json({
                    success: false,
                    error: 'Forbidden: You can only edit your own job postings.'
                });
            }

            const { title, company, location, description } = req.body;
            if (!title || !company || !location || !description) {
                return res.status(400).json({
                    success: false,
                    message: "Hata: 'title', 'company', 'location' ve 'description' alanları zorunludur!"
                });
            }

            const updatedJob = await JobPostingModel.update(req.params.id, req.body);
            res.json({
                success: true,
                message: "İş ilanı başarıyla güncellendi (PUT)!",
                data: updatedJob
            });
        } catch (err) {
            res.status(500).json({ success: false, message: err.message });
        }
    },

    // 🩹 [DIRECT ROUTE: PATCH /api/jobs/:id] İlanı kısmen güncelle (Sadece sahibi veya Admin)
    patch: async (req, res) => {
        try {
            const existing = await JobPostingModel.findById(req.params.id);
            if (!existing) {
                return res.status(404).json({
                    success: false,
                    message: `Hata: ${req.params.id} ID numaralı iş ilanı bulunamadı!`
                });
            }
            const isAdmin = req.user && req.user.role === 'Admin';
            if (!isAdmin && Number(existing.posted_by) !== Number(req.user.id)) {
                return res.status(403).json({
                    success: false,
                    error: 'Forbidden: You can only update your own job postings.'
                });
            }

            const patchedJob = await JobPostingModel.patch(req.params.id, req.body);
            res.json({
                success: true,
                message: "İş ilanı kısmen güncellendi (PATCH)!",
                data: patchedJob
            });
        } catch (err) {
            res.status(500).json({ success: false, message: err.message });
        }
    },

    // 🗑️ [DIRECT ROUTE: DELETE /api/jobs/:id] İlanı sil (Sadece sahibi veya Admin)
    delete: async (req, res) => {
        try {
            const existing = await JobPostingModel.findById(req.params.id);
            if (!existing) {
                return res.status(404).json({
                    success: false,
                    message: `Hata: ${req.params.id} ID numaralı iş ilanı bulunamadı!`
                });
            }
            const isAdmin = req.user && req.user.role === 'Admin';
            if (!isAdmin && Number(existing.posted_by) !== Number(req.user.id)) {
                return res.status(403).json({
                    success: false,
                    error: 'Forbidden: You can only delete your own job postings.'
                });
            }

            const deleted = await JobPostingModel.delete(req.params.id);
            res.json({
                success: true,
                message: "İş ilanı başarıyla silindi!",
                data: deleted
            });
        } catch (err) {
            res.status(500).json({ success: false, message: err.message });
        }
    },

    // 🔗 [NESTED ROUTE: GET /api/users/:userId/jobs] Belirli kullanıcının iş ilanlarını getir
    getByUser: async (req, res) => {
        try {
            const userId = req.params.userId || req.params.id;
            const UserModel = require('../models/userModel');
            const user = await UserModel.findById(userId);
            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: `Hata: ${userId} ID numaralı kullanıcı bulunamadı!`
                });
            }

            const jobs = await JobPostingModel.findByUser(userId);
            res.json({
                success: true,
                user_id: Number(userId),
                count: jobs.length,
                data: jobs
            });
        } catch (err) {
            res.status(500).json({ success: false, message: err.message });
        }
    },

    // 🔗 [NESTED ROUTE: POST /api/users/:userId/jobs] Belirli kullanıcı adına iş ilanı oluştur
    createForUser: async (req, res) => {
        try {
            const userId = req.params.userId || req.params.id;
            const UserModel = require('../models/userModel');
            const user = await UserModel.findById(userId);
            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: `Hata: ${userId} ID numaralı kullanıcı bulunamadı!`
                });
            }

            const payload = { ...req.body, posted_by: Number(userId) };

            const { title, company, location, description } = payload;
            if (!title || !company || !location || !description) {
                return res.status(400).json({
                    success: false,
                    message: "Hata: 'title', 'company', 'location' ve 'description' alanları zorunludur!"
                });
            }

            const newJob = await JobPostingModel.create(payload);
            res.status(201).json({
                success: true,
                message: `Kullanıcı (#${userId}) adına iş ilanı başarıyla oluşturuldu!`,
                data: newJob
            });
        } catch (err) {
            res.status(500).json({ success: false, message: err.message });
        }
    }
};

module.exports = apiJobPostingController;
