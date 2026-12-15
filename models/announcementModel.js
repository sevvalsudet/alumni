// models/announcementModel.js
// 🎓 MVC Mimarisi - Model Katmanı (Announcement Model with Database Connection)
// Gerçek MySQL veritabanı sorguları (SELECT, INSERT, UPDATE, DELETE) ve kesintisiz fallback desteği.

const { pool } = require('../config/db');

const fs = require('fs');
const path = require('path');
const announcementFactory = require('../factories/announcementFactory');

const SEED_PATH = path.join(__dirname, '..', 'data', 'seedData.json');

// In-memory fallback veri kümesi (seedData.json veya Factory üzerinden 10 zengin duyuru yükler)
function loadFallbackAnnouncements() {
    if (fs.existsSync(SEED_PATH)) {
        try {
            const data = JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));
            if (data.announcements && data.announcements.length > 0) {
                return data.announcements;
            }
        } catch (e) {}
    }
    announcementFactory.resetId(1);
    return announcementFactory.createMany(10, { author_id: 1, author: 'Admin' });
}

function persistFallbackAnnouncements() {
    try {
        let data = {};
        if (fs.existsSync(SEED_PATH)) {
            data = JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));
        }
        data.announcements = fallbackAnnouncements;
        fs.writeFileSync(SEED_PATH, JSON.stringify(data, null, 2), 'utf8');
    } catch (e) {
        console.error('Failed to persist fallback announcements:', e.message);
    }
}

let fallbackAnnouncements = loadFallbackAnnouncements();

const AnnouncementModel = {
    // 📖 [READ ALL] GET all announcements from database
    findAll: async () => {
        try {
            const [rows] = await pool.query(`
                SELECT a.*, COALESCE(u.name, 'Admin') AS author 
                FROM announcements a
                LEFT JOIN users u ON a.author_id = u.id
                ORDER BY a.id ASC
            `);
            return rows;
        } catch (err) {
            return fallbackAnnouncements;
        }
    },

    // 🔍 [READ ONE] GET announcement by ID from database
    findById: async (id) => {
        try {
            const [rows] = await pool.query(`
                SELECT a.*, COALESCE(u.name, 'Admin') AS author 
                FROM announcements a
                LEFT JOIN users u ON a.author_id = u.id
                WHERE a.id = ?
            `, [Number(id)]);
            return rows[0] || null;
        } catch (err) {
            return fallbackAnnouncements.find(a => a.id === Number(id)) || null;
        }
    },

    // ➕ [CREATE] INSERT new announcement into database
    create: async (data) => {
        const date = data.date || new Date().toISOString().split('T')[0];
        const category = data.category || 'General';
        const priority = data.priority || 'Normal';
        const authorId = Number(data.author_id) || 1;

        try {
            const [result] = await pool.execute(
                `INSERT INTO announcements (author_id, title, content, category, date, priority)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [authorId, data.title, data.content, category, date, priority]
            );
            return {
                id: result.insertId,
                author_id: authorId,
                author: data.author || 'Admin',
                title: data.title,
                content: data.content,
                category,
                date,
                priority
            };
        } catch (err) {
            const maxId = fallbackAnnouncements.length > 0 ? Math.max(...fallbackAnnouncements.map(a => a.id)) : 0;
            const newAnnouncement = {
                id: maxId + 1,
                author_id: authorId,
                title: data.title,
                content: data.content,
                author: data.author || "Admin",
                date,
                category,
                priority,
                image_url: data.image_url || null,
                approval_status: data.approval_status || 'Approved'
            };
            fallbackAnnouncements.push(newAnnouncement);
            persistFallbackAnnouncements();
            return newAnnouncement;
        }
    },

    // ✏️ [UPDATE - PUT] UPDATE announcement in database
    update: async (id, data) => {
        const date = data.date || new Date().toISOString().split('T')[0];
        const category = data.category || 'General';
        const priority = data.priority || 'Normal';
        const authorId = Number(data.author_id) || 1;

        try {
            await pool.execute(
                `UPDATE announcements SET title=?, content=?, category=?, date=?, priority=? WHERE id=?`,
                [data.title, data.content, category, date, priority, Number(id)]
            );
            return await AnnouncementModel.findById(id);
        } catch (err) {
            const index = fallbackAnnouncements.findIndex(a => a.id === Number(id));
            if (index === -1) return null;
            fallbackAnnouncements[index] = {
                ...fallbackAnnouncements[index],
                title: data.title,
                content: data.content,
                author: data.author || fallbackAnnouncements[index].author,
                date,
                category,
                priority
            };
            persistFallbackAnnouncements();
            return fallbackAnnouncements[index];
        }
    },

    // 🩹 [UPDATE - PATCH] Partially UPDATE announcement in database
    patch: async (id, data) => {
        try {
            const fields = Object.keys(data).filter(k => k !== 'id');
            if (fields.length === 0) return await AnnouncementModel.findById(id);

            const setClause = fields.map(f => `\`${f}\` = ?`).join(', ');
            const values = fields.map(f => data[f]);
            values.push(Number(id));

            await pool.execute(`UPDATE announcements SET ${setClause} WHERE id = ?`, values);
            return await AnnouncementModel.findById(id);
        } catch (err) {
            const announcement = fallbackAnnouncements.find(a => a.id === Number(id));
            if (!announcement) return null;
            Object.assign(announcement, data);
            persistFallbackAnnouncements();
            return announcement;
        }
    },

    // 🗑️ [DELETE] DELETE announcement from database
    delete: async (id) => {
        try {
            const item = await AnnouncementModel.findById(id);
            if (!item) return null;
            await pool.execute('DELETE FROM announcements WHERE id = ?', [Number(id)]);
            return item;
        } catch (err) {
            const index = fallbackAnnouncements.findIndex(a => a.id === Number(id));
            if (index === -1) return null;
            const deleted = fallbackAnnouncements.splice(index, 1)[0];
            persistFallbackAnnouncements();
            return deleted;
        }
    },

    // ==========================================
    // 🔗 MODEL İLİŞKİLERİ (RELATIONSHIPS)
    // ==========================================

    // 👤 [RELATIONSHIP: BelongsTo] Duyurunun yazarını getir (author_id -> users.id)
    getAuthor: async (announcementId) => {
        const announcement = await AnnouncementModel.findById(announcementId);
        if (!announcement || !announcement.author_id) return null;
        const UserModel = require('./userModel');
        return await UserModel.findById(announcement.author_id);
    },

    // 📢 [RELATIONSHIP: HasMany Inversion] Belirli bir yazarın duyurularını getir
    findByAuthor: async (authorId) => {
        const UserModel = require('./userModel');
        return await UserModel.getAnnouncements(authorId);
    }
};

module.exports = AnnouncementModel;
