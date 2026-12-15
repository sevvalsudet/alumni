// controllers/announcementController.js
// Web Controller — EJS view render eder (Tarayıcı arayüzü için, async database desteğiyle)

const AnnouncementModel = require('../models/announcementModel');

const announcementController = {

    // GET /announcements → Onaylı duyuruları (ve Alumni'nin kendi onay bekleyenlerini) listele
    getAll: async (req, res) => {
        try {
            let announcements = await AnnouncementModel.findAll();
            const isAdmin = req.user && req.user.role === 'Admin';
            if (!isAdmin) {
                announcements = announcements.filter(a => {
                    const status = a.approval_status || 'Approved';
                    if (status === 'Approved') return true;
                    return req.user && Number(a.author_id) === Number(req.user.id);
                });
            }
            res.render('announcements', {
                announcements,
                pendingNotice: req.query.pending === 'true'
            });
        } catch (err) {
            console.error('Error fetching announcements:', err);
            res.status(500).render('500', { error: err });
        }
    },

    // GET /announcements/:id → Duyuru detay sayfası + Related Notices
    getById: async (req, res) => {
        try {
            const [announcement, all] = await Promise.all([
                AnnouncementModel.findById(req.params.id),
                AnnouncementModel.findAll()
            ]);
            if (!announcement) {
                return res.status(404).send('<h1>404 - Announcement not found</h1><a href="/announcements">← Back</a>');
            }
            const relatedAnnouncements = (all || [])
                .filter(a => Number(a.id) !== Number(announcement.id) && (!a.approval_status || a.approval_status === 'Approved') && a.category === announcement.category)
                .slice(0, 3);
            res.render('announcementDetail', { announcement, relatedAnnouncements });
        } catch (err) {
            console.error('Error fetching announcement:', err);
            res.status(500).send('<h1>500 - Sunucu Hatası</h1>');
        }
    },

    // POST /announcements → Yeni duyuru oluştur (Admin direkt yayınlar, Alumni onaya gönderir)
    create: async (req, res) => {
        try {
            const { title, content, author, date, category, image_url } = req.body;
            if (!title || !content) {
                return res.status(400).send('<h1>Error: title and content are required!</h1><a href="/announcements">← Back</a>');
            }
            const isAdmin = req.user && req.user.role === 'Admin';
            await AnnouncementModel.create({
                title,
                content,
                author_id: req.user ? req.user.id : 1,
                author: author || (req.user ? req.user.name : 'Office of Alumni Relations'),
                date,
                category,
                image_url: image_url ? image_url.trim() : null,
                approval_status: isAdmin ? 'Approved' : 'Pending'
            });
            res.redirect(isAdmin ? '/announcements' : '/announcements?pending=true');
        } catch (err) {
            console.error('Error creating announcement:', err);
            res.status(500).render('500', { error: err });
        }
    },

    // GET /announcements/:id/edit → Düzenleme formunu göster
    editForm: async (req, res) => {
        try {
            const announcement = await AnnouncementModel.findById(req.params.id);
            if (!announcement) {
                return res.status(404).send('<h1>404 - Announcement not found</h1><a href="/announcements">← Back</a>');
            }
            res.render('announcementEdit', { announcement });
        } catch (err) {
            console.error('Error fetching announcement for edit:', err);
            res.status(500).send('<h1>500 - Sunucu Hatası</h1>');
        }
    },

    // POST /announcements/:id/update → Düzenleme formundan gelen veriyi kaydet
    update: async (req, res) => {
        try {
            const { title, content, author, date, category } = req.body;
            const updated = await AnnouncementModel.update(req.params.id, { title, content, author, date, category });
            if (!updated) {
                return res.status(404).send('<h1>404 - Announcement not found</h1><a href="/announcements">← Back</a>');
            }
            res.redirect('/announcements');
        } catch (err) {
            console.error('Error updating announcement:', err);
            res.status(500).send('<h1>500 - Duyuru güncellenemedi</h1>');
        }
    },

    // POST /announcements/:id/delete → Duyuruyu sil
    delete: async (req, res) => {
        try {
            await AnnouncementModel.delete(req.params.id);
            res.redirect('/announcements');
        } catch (err) {
            console.error('Error deleting announcement:', err);
            res.status(500).send('<h1>500 - Duyuru silinemedi</h1>');
        }
    }
};

module.exports = announcementController;
