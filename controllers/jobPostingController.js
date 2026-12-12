// controllers/jobPostingController.js
// 🎓 MVC - Web UI Controller for Job Postings (EJS Views)

const JobPostingModel = require('../models/jobPostingModel');
const UserModel = require('../models/userModel');

const jobPostingController = {
    // 📖 [DIRECT ROUTE: GET /jobs] Onaylı iş ilanlarını (ve Alumni'nin kendi onay bekleyenlerini) göster
    getAll: async (req, res) => {
        try {
            let jobs = await JobPostingModel.findAll();
            const isAdmin = req.user && req.user.role === 'Admin';
            if (!isAdmin) {
                jobs = jobs.filter(j => {
                    const status = j.approval_status || 'Approved';
                    if (status === 'Approved') return true;
                    return req.user && Number(j.posted_by) === Number(req.user.id);
                });
            }
            const users = isAdmin ? await UserModel.findAll() : [];
            res.render('jobs', {
                jobs,
                users,
                selectedUser: null,
                pendingNotice: req.query.pending === 'true'
            });
        } catch (err) {
            console.error('Error fetching jobs:', err);
            res.status(500).render('500', { error: err });
        }
    },

    // 🔍 [DIRECT ROUTE: GET /jobs/:id] Tek bir iş ilanının detay sayfasını göster
    getById: async (req, res) => {
        try {
            const job = await JobPostingModel.findById(req.params.id);
            if (!job) {
                return res.status(404).render('404', { url: req.originalUrl, method: 'GET' });
            }
            const canManageJob = Boolean(
                req.user && (req.user.role === 'Admin' || Number(job.posted_by) === Number(req.user.id))
            );
            const applicants = canManageJob ? await JobPostingModel.getApplicants(req.params.id) : [];
            const users = (req.user && req.user.role === 'Admin') ? await UserModel.findAll() : [];
            res.render('jobDetail', { job, applicants, users, canManageJob, appliedSuccess: req.query.applied === 'true' });
        } catch (err) {
            console.error('Error fetching job detail:', err);
            res.status(500).render('500', { error: err });
        }
    },

    // ➕ [DIRECT ROUTE: POST /jobs] Yeni iş ilanı oluştur
    create: async (req, res) => {
        try {
            const { title, company, location, employment_type, experience_level, salary, description, requirements, contact_email, application_url, application_deadline, posted_by } = req.body;
            if (!title || !company) {
                return res.status(400).send('<h1>Hata: Pozisyon başlığı ve şirket alanları zorunludur!</h1><a href="/jobs">← Geri</a>');
            }
            // Sadece Admin başka biri adına ilan açabilir; Alumni her zaman kendi adına açar
            const isAdmin = req.user && req.user.role === 'Admin';
            const ownerId = (isAdmin && posted_by)
                ? Number(posted_by)
                : Number(req.user.id);
            const approvalStatus = isAdmin ? 'Approved' : 'Pending';

            await JobPostingModel.create({
                title, company, location, employment_type, experience_level,
                salary, description, requirements, contact_email, application_url,
                application_deadline, posted_by: ownerId,
                approval_status: approvalStatus,
                is_active: isAdmin
            });
            res.redirect(isAdmin ? '/jobs' : '/jobs?pending=true');
        } catch (err) {
            console.error('Error creating job:', err);
            res.status(500).render('500', { error: err });
        }
    },

    // 🗑️ [DIRECT ROUTE: POST /jobs/:id/delete] İlanı sil (Sadece ilan sahibi Alumni veya Admin)
    delete: async (req, res) => {
        try {
            const job = await JobPostingModel.findById(req.params.id);
            if (!job) {
                return res.status(404).render('404', { url: req.originalUrl, method: 'POST' });
            }
            const canDelete = req.user && (req.user.role === 'Admin' || Number(job.posted_by) === Number(req.user.id));
            if (!canDelete) {
                return res.status(403).render('403', {
                    method: req.method,
                    path: req.originalUrl,
                    requiredRoles: ['Admin', 'Job Owner']
                });
            }
            await JobPostingModel.delete(req.params.id);
            res.redirect('/jobs');
        } catch (err) {
            console.error('Error deleting job:', err);
            res.status(500).render('500', { error: err });
        }
    },

    // 🔗 [NESTED ROUTE: GET /users/:id/jobs] Belirli bir kullanıcının ilanlarını listeleyen sayfa
    getUserJobs: async (req, res) => {
        try {
            const userId = Number(req.params.id);
            const user = await UserModel.findById(userId);
            if (!user) {
                return res.status(404).send('<h1>404 - Kullanıcı Bulunamadı</h1><a href="/users">← Kullanıcılara Dön</a>');
            }
            const jobs = await JobPostingModel.findByUser(userId);
            const users = [user];
            res.render('jobs', { jobs, users, selectedUser: user });
        } catch (err) {
            console.error('Error fetching nested user jobs:', err);
            res.status(500).send('<h1>500 - Kullanıcı ilanları yüklenirken hata oluştu</h1>');
        }
    }
};

module.exports = jobPostingController;
