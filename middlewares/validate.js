// middlewares/validate.js
// Week 07 Route-Level Validation Middleware (short-circuits with 400 and field map)

function validate(rules) {
    return (req, res, next) => {
        const body = req.body || {};
        const fields = {};

        for (const [field, rule] of Object.entries(rules)) {
            const raw = body[field];
            const val = typeof raw === 'string' ? raw.trim() : raw;
            const isEmpty = val === undefined || val === null || val === '';

            if (rule.required && isEmpty) {
                fields[field] = `${field} is required`;
                continue;
            }
            if (!isEmpty && rule.type === 'string' && typeof raw !== 'string') {
                fields[field] = `${field} must be a string`;
                continue;
            }
            if (!isEmpty && rule.maxLength && String(val).length > rule.maxLength) {
                fields[field] = `${field} must be at most ${rule.maxLength} characters`;
                continue;
            }
            if (!isEmpty && rule.minLength && String(val).length < rule.minLength) {
                fields[field] = `${field} must be at least ${rule.minLength} characters`;
            }
        }

        if (Object.keys(fields).length > 0) {
            return res.status(400).json({
                success: false,
                error: 'validation failed',
                fields
            });
        }

        return next();
    };
}

const jobPostingRules = {
    title: { required: true, type: 'string', maxLength: 120 },
    company: { required: true, type: 'string', maxLength: 120 },
    location: { required: false, type: 'string', maxLength: 120 },
    description: { required: false, type: 'string', maxLength: 5000 }
};

module.exports = {
    validate,
    jobPostingRules
};
