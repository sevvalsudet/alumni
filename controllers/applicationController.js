// controllers/applicationController.js
// 🎓 MVC - Web UI Controller for Job Applications (EJS Views)

const ApplicationModel = require('../models/applicationModel');
const JobPostingModel = require('../models/jobPostingModel');
const UserModel = require('../models/userModel');
const mailService = require('../services/mailService');

const applicationController = {
    // 📖 [DIRECT ROUTE: GET /applications] Role göre başvuruları listele
    getAll: async (req, res) => {
        try {
            const filters = {};
            if (req.query.status) filters.status = req.query.status;
            if (req.query.job_id) filters.job_id = req.query.job_id;
            if (req.query.user_id) filters.user_id = req.query.user_id;

            let applications = await ApplicationModel.findAll(filters);
            const jobs = await JobPostingModel.findAll();
            const users = (req.user && req.user.role === 'Admin') ? await UserModel.findAll() : [];

            // Gizlilik & RBAC Filtrelemesi:
            // - Student: sadece kendi başvurularını görür
            // - Alumni: kendi başvurularını + kendi açtığı ilanlara gelen başvuruları görür
            // - Admin: tüm başvuruları görür
            if (req.user && req.user.role === 'Student') {
                applications = applications.filter(a => Number(a.user_id) === Number(req.user.id));
            } else if (req.user && req.user.role === 'Alumni') {
                const ownedJobIds = new Set(
                    jobs.filter(j => Number(j.posted_by) === Number(req.user.id)).map(j => Number(j.id))
                );
                applications = applications.filter(
                    a => Number(a.user_id) === Number(req.user.id) || ownedJobIds.has(Number(a.job_id))
                );
            }

            res.render('applications', {
                applications,
                jobs,
                users,
                filterType: null,
                filterTarget: null,
                selectedStatus: req.query.status || '',
                errorMessage: null,
                appliedSuccess: req.query.applied === 'true'
            });
        } catch (err) {
            console.error('Error fetching applications:', err);
            res.status(500).render('500', { error: err });
        }
    },

    // 🔍 [DIRECT ROUTE: GET /applications/:id] Tek bir başvurunun detay sayfasını göster (Gizlilik korumalı)
    getById: async (req, res) => {
        try {
            const application = await ApplicationModel.findById(req.params.id);
            if (!application) {
                return res.status(404).render('404', { url: req.originalUrl, method: 'GET' });
            }
            const job = await JobPostingModel.findById(application.job_id);
            const isAdmin = req.user && req.user.role === 'Admin';
            const isApplicant = req.user && Number(application.user_id) === Number(req.user.id);
            const isJobOwner = req.user && job && Number(job.posted_by) === Number(req.user.id);

            if (!isAdmin && !isApplicant && !isJobOwner) {
                return res.status(403).render('403', {
                    method: req.method,
                    path: req.originalUrl,
                    requiredRoles: ['Admin', 'Applicant', 'Job Owner']
                });
            }

            res.render('applicationDetail', {
                application,
                message: null,
                canReview: Boolean(isAdmin || isJobOwner),
                canDelete: Boolean(isAdmin || isApplicant)
            });
        } catch (err) {
            console.error('Error fetching application detail:', err);
            res.status(500).render('500', { error: err });
        }
    },

    // ➕ [DIRECT ROUTE: POST /applications] Yeni başvuru oluştur (Formdan)
    create: async (req, res) => {
        try {
            const { job_id, user_id, resume_url, cover_letter } = req.body;
            // Sadece Admin başka bir üye adına başvuru oluşturabilir; diğer herkes kendi adına başvurur
            const applicantId = (req.user && req.user.role === 'Admin' && user_id)
                ? Number(user_id)
                : Number(req.user.id);

            if (!job_id || !applicantId) {
                return res.status(400).send('<h1>Hata: İlan seçimi zorunludur!</h1><a href="/applications">← Geri</a>');
            }

            await ApplicationModel.create({
                job_id: Number(job_id),
                user_id: applicantId,
                resume_url: resume_url || null,
                cover_letter: cover_letter || null,
                status: 'Pending'
            });

            // 📧 Outservice: Başvuru alındı e-postası gönder (non-blocking)
            Promise.all([UserModel.findById(applicantId), JobPostingModel.findById(job_id)])
                .then(([applicant, job]) => mailService.sendApplicationSubmittedEmail({ applicant, job }))
                .catch(err => console.error('Application email error:', err.message));

            // If referred from job page, redirect back there with confirmation banner
            const referer = req.headers.referer;
            if (referer && referer.includes('/jobs/')) {
                const base = referer.split('?')[0];
                return res.redirect(`${base}?applied=true`);
            }
            res.redirect('/applications?applied=true');
        } catch (err) {
            console.error('Error creating application:', err);
            if (err.code === 'ER_DUP_ENTRY' || err.message.includes('Duplicate')) {
                return res.status(400).send('<h1>Hata: Bu ilana zaten başvuru yaptınız!</h1><a href="/applications">← Geri Dön</a>');
            }
            res.status(500).render('500', { error: err });
        }
    },

    // 🩹 [DIRECT ROUTE: POST /applications/:id/status] Başvuru durumunu güncelle (İlan sahibi Alumni veya Admin)
    updateStatus: async (req, res) => {
        try {
            const app = await ApplicationModel.findById(req.params.id);
            if (!app) {
                return res.status(404).render('404', { url: req.originalUrl, method: 'POST' });
            }
            const job = await JobPostingModel.findById(app.job_id);
            const canReview = req.user && (
                req.user.role === 'Admin' || (job && Number(job.posted_by) === Number(req.user.id))
            );
            if (!canReview) {
                return res.status(403).render('403', {
                    method: req.method,
                    path: req.originalUrl,
                    requiredRoles: ['Admin', 'Job Owner']
                });
            }

            const { status } = req.body;
            await ApplicationModel.updateStatus(req.params.id, status);

            // 📧 Outservice: Başvuru durum güncelleme bildirimi (non-blocking)
            UserModel.findById(app.user_id)
                .then(applicant => mailService.sendApplicationStatusEmail({ applicant, job, status }))
                .catch(err => console.error('Status update email error:', err.message));

            res.redirect(`/applications/${req.params.id}`);
        } catch (err) {
            console.error('Error updating status:', err);
            res.status(500).render('500', { error: err });
        }
    },

    // 🗑️ [DIRECT ROUTE: POST /applications/:id/delete] Başvuruyu sil (Sadece başvuran kişi veya Admin)
    delete: async (req, res) => {
        try {
            const app = await ApplicationModel.findById(req.params.id);
            if (!app) {
                return res.status(404).render('404', { url: req.originalUrl, method: 'POST' });
            }
            const canDelete = req.user && (
                req.user.role === 'Admin' || Number(app.user_id) === Number(req.user.id)
            );
            if (!canDelete) {
                return res.status(403).render('403', {
                    method: req.method,
                    path: req.originalUrl,
                    requiredRoles: ['Admin', 'Applicant']
                });
            }

            await ApplicationModel.delete(req.params.id);
            res.redirect('/applications');
        } catch (err) {
            console.error('Error deleting application:', err);
            res.status(500).render('500', { error: err });
        }
    },

    // 🔗 [NESTED ROUTE: GET /jobs/:id/applications] Belirli iş ilanına gelen başvuruları göster (Sadece ilan sahibi Alumni veya Admin)
    getJobApplications: async (req, res) => {
        try {
            const jobId = Number(req.params.id);
            const job = await JobPostingModel.findById(jobId);
            if (!job) {
                return res.status(404).render('404', { url: req.originalUrl, method: 'GET' });
            }
            const canView = req.user && (req.user.role === 'Admin' || Number(job.posted_by) === Number(req.user.id));
            if (!canView) {
                return res.status(403).render('403', {
                    method: req.method,
                    path: req.originalUrl,
                    requiredRoles: ['Admin', 'Job Owner']
                });
            }
            const applications = await ApplicationModel.findByJob(jobId);
            const users = (req.user && req.user.role === 'Admin') ? await UserModel.findAll() : [];
            res.render('applications', {
                applications,
                jobs: [job],
                users,
                filterType: 'job',
                filterTarget: job,
                selectedStatus: '',
                errorMessage: null
            });
        } catch (err) {
            console.error('Error fetching job applications:', err);
            res.status(500).render('500', { error: err });
        }
    },

    // 🔗 [NESTED ROUTE: GET /users/:id/applications] Belirli bir kullanıcının yaptığı başvuruları göster
    getUserApplications: async (req, res) => {
        try {
            const userId = Number(req.params.id);
            const user = await UserModel.findById(userId);
            if (!user) {
                return res.status(404).send('<h1>404 - Kullanıcı Bulunamadı</h1><a href="/users">← Kullanıcılara Dön</a>');
            }
            const applications = await ApplicationModel.findByUser(userId);
            const jobs = await JobPostingModel.findAll();
            res.render('applications', {
                applications,
                jobs,
                users: [user],
                filterType: 'user',
                filterTarget: user,
                selectedStatus: '',
                errorMessage: null
            });
        } catch (err) {
            console.error('Error fetching user applications:', err);
            res.status(500).send('<h1>500 - Kullanıcı başvuruları yüklenirken hata oluştu</h1>');
        }
    }
};

module.exports = applicationController;
