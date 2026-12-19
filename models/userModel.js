// models/userModel.js
// 🎓 MVC Mimarisi - Model Katmanı (User Model with Database Connection)
// Gerçek MySQL veritabanı sorguları (SELECT, INSERT, UPDATE, DELETE) ve kesintisiz fallback desteği.

const { pool } = require('../config/db');

const fs = require('fs');
const path = require('path');
const userFactory = require('../factories/userFactory');

const SEED_PATH = path.join(__dirname, '..', 'data', 'seedData.json');

// In-memory fallback veri kümesi (seedData.json veya Factory üzerinden 25 zengin kullanıcı yükler)
function loadFallbackUsers() {
    if (fs.existsSync(SEED_PATH)) {
        try {
            const data = JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));
            if (data.users && data.users.length > 0) {
                return data.users;
            }
        } catch (e) {}
    }
    userFactory.resetId(1);
    return [
        userFactory.create({ id: 1, name: "Şevval Sude", email: "sevvalsude@alumni.edu", role: "Admin", department: "Computer Engineering", company: "Alumni Administration" }),
        userFactory.create({ id: 2, name: "Sude Top", email: "sude@alumni.edu", role: "Alumni", department: "Computer Engineering", company: "Google" }),
        userFactory.create({ id: 3, name: "Şevval Çelik", email: "sevval@alumni.edu", role: "Alumni", department: "Software Engineering", company: "Microsoft" }),
        ...(() => { userFactory.resetId(4); return userFactory.createMany(22); })()
    ];
}

// Fallback modunda yapılan kullanıcı değişikliklerini seedData.json'a kalıcı olarak kaydeder
function persistFallbackUsers() {
    try {
        let data = {};
        if (fs.existsSync(SEED_PATH)) {
            data = JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));
        }
        data.users = fallbackUsers;
        fs.writeFileSync(SEED_PATH, JSON.stringify(data, null, 2), 'utf8');
    } catch (e) {
        console.error('Failed to persist fallback users to seedData.json:', e.message);
    }
}

let fallbackUsers = loadFallbackUsers();

const UserModel = {
    // 📖 [READ ALL] GET all users from database
    findAll: async () => {
        try {
            const [rows] = await pool.query('SELECT * FROM users ORDER BY id ASC');
            return rows;
        } catch (err) {
            return fallbackUsers;
        }
    },

    // 🔍 [READ ONE] GET user by ID from database
    // 🎓 Tahtadaki Mantık: User.find(1, { include: 'jobs' })
    // User ve Job-Postings doğrudan bağlı değildir, application junction tablosu üzerinden M:N bağlıdır!
    findById: async (id, options = {}) => {
        let user = null;
        try {
            const [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [Number(id)]);
            user = rows[0] || null;
        } catch (err) {
            user = fallbackUsers.find(u => u.id === Number(id)) || null;
        }

        if (!user) return null;

        // Tahtada yazan: User.find(1, { include: 'jobs' })
        const shouldIncludeJobs = options && (options.include === 'jobs' || (Array.isArray(options.include) && options.include.includes('jobs')));
        if (shouldIncludeJobs) {
            user = {
                ...user,
                jobs: await UserModel.getAppliedJobs(id)
            };
        }

        return user;
    },

    // 🎓 Tahtadaki Sözdizimi: User.find(1, { include: 'jobs' })
    find: async (id, options = {}) => {
        return await UserModel.findById(id, options);
    },

    // 🔍 [FIND BY EMAIL] E-posta ile kullanıcı arama (Mükerrer kontrolü & Auth)
    findByEmail: async (email) => {
        if (!email) return null;
        try {
            const [rows] = await pool.query('SELECT * FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1', [email.trim()]);
            return rows[0] || null;
        } catch (err) {
            return fallbackUsers.find(u => u.email && u.email.toLowerCase() === email.trim().toLowerCase()) || null;
        }
    },

    // ➕ [CREATE] INSERT new user into database
    create: async (userData) => {
        const email = userData.email || `${userData.name.toLowerCase().replace(/[^a-z0-9]/g, '')}${Date.now().toString().slice(-4)}@alumni.edu`;
        const role = userData.role || 'Alumni';
        const department = userData.department || 'General';
        const company = userData.company || null;
        const graduationYear = userData.graduation_year ? Number(userData.graduation_year) : null;
        const bio = userData.bio || null;
        const phone = userData.phone || null;
        const linkedinUrl = userData.linkedin_url || null;
        const githubUrl = userData.github_url || null;
        const passwordHash = userData.password_hash || null;

        try {
            const [result] = await pool.execute(
                `INSERT INTO users (name, email, password_hash, role, department, company, graduation_year, bio, phone, linkedin_url, github_url)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    userData.name,
                    email,
                    passwordHash,
                    role,
                    department,
                    company,
                    graduationYear,
                    bio,
                    phone,
                    linkedinUrl,
                    githubUrl
                ]
            );
            return {
                id: result.insertId,
                name: userData.name,
                email,
                role,
                department,
                company,
                graduation_year: graduationYear,
                bio,
                phone,
                linkedin_url: linkedinUrl,
                github_url: githubUrl
            };
        } catch (err) {
            const nextId = fallbackUsers.length > 0 ? Math.max(...fallbackUsers.map(u => u.id)) + 1 : 1;
            const newUser = {
                id: nextId,
                name: userData.name,
                email,
                password_hash: passwordHash,
                role,
                department,
                company,
                graduation_year: graduationYear,
                bio,
                phone,
                linkedin_url: linkedinUrl,
                github_url: githubUrl,
                is_verified: userData.is_verified !== undefined ? Boolean(userData.is_verified) : true,
                verification_token_hash: userData.verification_token_hash || null,
                verification_token_expires: userData.verification_token_expires || null
            };
            fallbackUsers.push(newUser);
            persistFallbackUsers();
            return newUser;
        }
    },

    findByVerificationTokenHash: async (tokenHash) => {
        if (!tokenHash) return null;
        try {
            const [rows] = await pool.query('SELECT * FROM users WHERE verification_token_hash = ? LIMIT 1', [tokenHash]);
            return rows[0] || null;
        } catch (err) {
            return fallbackUsers.find(u => u.verification_token_hash === tokenHash) || null;
        }
    },

    // ✏️ [UPDATE - PUT] UPDATE user in database
    update: async (id, updateData) => {
        try {
            await pool.execute(
                `UPDATE users SET name=?, role=?, department=?, company=? WHERE id=?`,
                [
                    updateData.name,
                    updateData.role,
                    updateData.department || null,
                    updateData.company || null,
                    Number(id)
                ]
            );
            return await UserModel.findById(id);
        } catch (err) {
            const index = fallbackUsers.findIndex(u => u.id === Number(id));
            if (index === -1) return null;
            fallbackUsers[index] = {
                ...fallbackUsers[index],
                name: updateData.name || fallbackUsers[index].name,
                role: updateData.role || fallbackUsers[index].role,
                department: updateData.department || null,
                company: updateData.company || null
            };
            persistFallbackUsers();
            return fallbackUsers[index];
        }
    },

    // 🩹 [UPDATE - PATCH] Partially UPDATE user in database
    patch: async (id, partialData) => {
        try {
            const fields = Object.keys(partialData).filter(k => k !== 'id');
            if (fields.length === 0) return await UserModel.findById(id);

            const setClause = fields.map(f => `\`${f}\` = ?`).join(', ');
            const values = fields.map(f => partialData[f]);
            values.push(Number(id));

            await pool.execute(`UPDATE users SET ${setClause} WHERE id = ?`, values);
            return await UserModel.findById(id);
        } catch (err) {
            const user = fallbackUsers.find(u => u.id === Number(id));
            if (!user) return null;
            Object.assign(user, partialData);
            persistFallbackUsers();
            return user;
        }
    },

    // 🗑️ [DELETE] DELETE user from database
    delete: async (id) => {
        try {
            const user = await UserModel.findById(id);
            if (!user) return null;
            await pool.execute('DELETE FROM users WHERE id = ?', [Number(id)]);
            return user;
        } catch (err) {
            const index = fallbackUsers.findIndex(u => u.id === Number(id));
            if (index === -1) return null;
            const deleted = fallbackUsers.splice(index, 1)[0];
            persistFallbackUsers();
            return deleted;
        }
    },

    // ==========================================
    // 🔗 MODEL İLİŞKİLERİ (RELATIONSHIPS)
    // ==========================================

    // 💼 [RELATIONSHIP: HasMany] Kullanıcının YAYINLADIĞI iş ilanlarını getir (1:N via posted_by FK)
    getJobPostings: async (userId) => {
        const JobPostingModel = require('./jobPostingModel');
        return await JobPostingModel.findByUser(userId);
    },

    // 📢 [RELATIONSHIP: HasMany] Kullanıcının yazdığı tüm duyuruları getir (1:N)
    getAnnouncements: async (userId) => {
        try {
            const [rows] = await pool.query('SELECT * FROM announcements WHERE author_id = ? ORDER BY date DESC', [Number(userId)]);
            return rows;
        } catch (err) {
            const AnnouncementModel = require('./announcementModel');
            const all = await AnnouncementModel.findAll();
            return all.filter(a => Number(a.author_id) === Number(userId));
        }
    },

    // 📝 [RELATIONSHIP: HasMany] Kullanıcının yaptığı tüm başvuruları getir (1:N via applications FK)
    getApplications: async (userId) => {
        const ApplicationModel = require('./applicationModel');
        return await ApplicationModel.findByUser(userId);
    },

    // 🔗 [RELATIONSHIP: BelongsToMany] Kullanıcının başvurduğu iş ilanlarını getir
    //    User (m) <--applications--> JobPosting (n)  [M:N — JUNCTION TABLE: applications]
    //    Kullanıcı → JobPostings arasında DOĞRUDAN bağlantı YOK, applications üzerinden geçer.
    //    Eşdeğer Sequelize: User.findOne({ where: { id }, include: [{ model: JobPosting, through: Application }] })
    getAppliedJobs: async (userId) => {
        try {
            const sql = `
                SELECT 
                    j.*,
                    u.name AS posted_by_name,
                    a.id AS application_id,
                    a.status AS application_status,
                    a.applied_at
                FROM job_postings j
                INNER JOIN applications a ON j.id = a.job_id
                INNER JOIN users u ON j.posted_by = u.id
                WHERE a.user_id = ?
                ORDER BY a.applied_at DESC
            `;
            const [rows] = await pool.query(sql, [Number(userId)]);
            return rows;
        } catch (err) {
            // Offline fallback: go through applications in-memory
            const ApplicationModel = require('./applicationModel');
            const JobPostingModel = require('./jobPostingModel');
            const userApplications = await ApplicationModel.findByUser(userId);
            const jobs = [];
            for (const app of userApplications) {
                const job = await JobPostingModel.findById(app.job_id);
                if (job) {
                    jobs.push({
                        ...job,
                        application_id: app.id,
                        application_status: app.status,
                        applied_at: app.applied_at
                    });
                }
            }
            return jobs;
        }
    }
};

module.exports = UserModel;
