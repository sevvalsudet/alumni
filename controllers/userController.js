// controllers/userController.js
// 🎓 MVC - Web UI Controller Katmanı (userController)
// Kullanıcı profili, rol bazlı kullanıcıya özel görünümler ve CRUD işlemlerini yönetir.

const fs = require('fs');
const path = require('path');
const UserModel = require('../models/userModel');
const JobPostingModel = require('../models/jobPostingModel');
const ApplicationModel = require('../models/applicationModel');
const AnnouncementModel = require('../models/announcementModel');
const mailService = require('../services/mailService');
const { hashPassword, verifyPassword } = require('./authController');

const userController = {
    // 📖 1. [READ ALL] GET /users -> Tüm kullanıcıları listeleyen View (users.ejs)
    getAll: async (req, res) => {
        try {
            const users = await UserModel.findAll();
            res.render('users', { users });
        } catch (err) {
            console.error('Error fetching users:', err);
            res.status(500).render('500', { error: err });
        }
    },

    // 🔍 2. [READ ONE] GET /users/:id -> Kullanıcıya özel detay & profil View'ı (userDetail.ejs)
    getById: async (req, res) => {
        try {
            const userId = Number(req.params.id);
            const user = await UserModel.findById(userId);
            if (!user) {
                return res.status(404).render('404', {
                    url: req.originalUrl,
                    method: 'GET'
                });
            }

            // Kullanıcıya özel verileri yükle (İş ilanları, Başvurular ve Duyurular)
            const [postedJobs, userApplications, allAnnouncements] = await Promise.all([
                JobPostingModel.findByUser(userId),
                ApplicationModel.findByUser(userId),
                AnnouncementModel.findAll()
            ]);
            const postedAnnouncements = (allAnnouncements || []).filter(
                a => Number(a.created_by) === userId || (a.author_name && a.author_name === user.name)
            );

            // Her ilana gelen başvuru sayısını ekle (Alumni/Admin için)
            const jobsWithCounts = await Promise.all(postedJobs.map(async (job) => {
                const applicants = await JobPostingModel.getApplicants(job.id);
                return {
                    ...job,
                    applicantCount: applicants.length
                };
            }));

            const welcome = req.query.welcome === 'true';
            const updated = req.query.updated === 'true';
            const passwordChanged = req.query.passwordChanged === 'true';
            const passwordError = req.query.passwordError ? String(req.query.passwordError) : '';
            const isSelf = req.user && req.user.id === userId;
            const isAdmin = req.user && req.user.role === 'Admin';
            const canEdit = isSelf || isAdmin;

            res.render('userDetail', {
                user,
                postedJobs: jobsWithCounts,
                postedAnnouncements,
                userApplications,
                welcome,
                updated,
                passwordChanged,
                passwordError,
                isSelf,
                isAdmin,
                canEdit
            });
        } catch (err) {
            console.error('Error fetching user profile:', err);
            res.status(500).render('500', { error: err });
        }
    },

    // ➕ 3. [CREATE] POST /users -> Formdan gelen yeni kullanıcıyı kaydeder
    create: async (req, res) => {
        try {
            const { name, role, department, company } = req.body;
            if (name && role) {
                await UserModel.create({ name, role, department, company });
            }
            res.redirect('/users');
        } catch (err) {
            console.error('Error creating user:', err);
            res.status(500).render('500', { error: err });
        }
    },

    // ✏️ 4. [UPDATE FORM] GET /users/:id/edit -> Kullanıcıyı düzenleme View'ını gösterir
    editForm: async (req, res) => {
        try {
            const userId = Number(req.params.id);
            const user = await UserModel.findById(userId);
            if (!user) {
                return res.status(404).render('404', {
                    url: req.originalUrl,
                    method: 'GET'
                });
            }

            const isSelf = req.user && req.user.id === userId;
            const isAdmin = req.user && req.user.role === 'Admin';

            res.render('userEdit', {
                user,
                isSelf,
                isAdmin
            });
        } catch (err) {
            console.error('Error loading edit form:', err);
            res.status(500).render('500', { error: err });
        }
    },

    // ✏️ 5. [UPDATE ACTION] POST /users/:id/update -> Güncellenen verileri kaydeder
    update: async (req, res) => {
        try {
            const userId = Number(req.params.id);
            const {
                name,
                role,
                department,
                company,
                graduation_year,
                bio,
                phone,
                linkedin_url,
                github_url,
                open_to_mentoring,
                avatar_data,
                remove_avatar
            } = req.body;

            const updateData = {
                name: name ? name.trim() : undefined,
                department: department ? department.trim() : null,
                company: company ? company.trim() : null,
                graduation_year: graduation_year ? Number(graduation_year) : null,
                bio: bio ? bio.trim() : null,
                phone: phone ? phone.trim() : null,
                linkedin_url: linkedin_url ? linkedin_url.trim() : null,
                github_url: github_url ? github_url.trim() : null,
                open_to_mentoring: open_to_mentoring === '1' || open_to_mentoring === 'on' || open_to_mentoring === true
            };

            // Profil fotoğrafı yükleme veya kaldırma
            if (remove_avatar === '1') {
                updateData.avatar_url = null;
            } else if (avatar_data && typeof avatar_data === 'string') {
                const match = avatar_data.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/);
                if (match) {
                    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
                    const buf = Buffer.from(match[2], 'base64');
                    if (buf.length <= 2 * 1024 * 1024) {
                        const uploadDir = path.join(__dirname, '..', 'public', 'uploads', 'avatars');
                        fs.mkdirSync(uploadDir, { recursive: true });
                        const filename = `user-${userId}-${Date.now()}.${ext}`;
                        fs.writeFileSync(path.join(uploadDir, filename), buf);
                        updateData.avatar_url = `/uploads/avatars/${filename}`;
                    }
                }
            }

            // DDD Kuralı: Sadece Admin rolü rolü değiştirebilir (Audit & Integrity Lock)
            if (req.user && req.user.role === 'Admin' && role) {
                updateData.role = role;
            }

            await UserModel.patch(userId, updateData);
            res.redirect(`/users/${userId}?updated=true`);
        } catch (err) {
            console.error('Error updating user:', err);
            res.status(500).render('500', { error: err });
        }
    },

    // 🔐 5b. [SECURITY] POST /users/:id/change-password -> Profilden şifre değiştirme (Kendi hesabı veya Admin)
    changePassword: async (req, res) => {
        try {
            const userId = Number(req.params.id);
            const { current_password, new_password, confirm_password } = req.body;
            const user = await UserModel.findById(userId);
            if (!user) {
                return res.status(404).render('404', { url: req.originalUrl, method: 'POST' });
            }

            const isSelf = req.user && Number(req.user.id) === userId;
            const isAdmin = req.user && req.user.role === 'Admin';

            // Kendi şifresini değiştiren herkes mevcut şifresini doğrulamak zorunda
            if (isSelf || !isAdmin) {
                const storedHash = user.password_hash || user.password;
                if (!current_password || !verifyPassword(current_password, storedHash)) {
                    return res.redirect(`/users/${userId}?passwordError=${encodeURIComponent('Current password is incorrect.')}`);
                }
            }

            if (!new_password || String(new_password).length < 6) {
                return res.redirect(`/users/${userId}?passwordError=${encodeURIComponent('New password must be at least 6 characters long.')}`);
            }

            if (new_password !== confirm_password) {
                return res.redirect(`/users/${userId}?passwordError=${encodeURIComponent('New passwords do not match.')}`);
            }

            const newHash = hashPassword(new_password);
            await UserModel.patch(userId, { password_hash: newHash });

            // Güvenlik bildirim maili (non-blocking)
            mailService.sendPasswordChangedEmail(user).catch(err =>
                console.error('Password changed email error:', err.message)
            );

            return res.redirect(`/users/${userId}?passwordChanged=true`);
        } catch (err) {
            console.error('Error changing password:', err);
            return res.status(500).render('500', { error: err });
        }
    },

    // 🗑️ 6. [DELETE ACTION] POST /users/:id/delete -> Kullanıcıyı siler (Admin only)
    delete: async (req, res) => {
        try {
            const targetId = Number(req.params.id);
            if (req.user && req.user.id === targetId) {
                return res.status(400).send('You cannot delete your own account.');
            }
            await UserModel.delete(targetId);
            res.redirect('/users');
        } catch (err) {
            console.error('Error deleting user:', err);
            res.status(500).render('500', { error: err });
        }
    }
};

module.exports = userController;
