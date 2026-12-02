// services/geminiService.js
// 🤖 External Services (Outservices) Layer - Google Gemini AI Career Assistant

require('dotenv').config();

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const PLACEHOLDER_KEYS = new Set(['', 'your_gemini_api_key_here']);

function getApiKey() {
    return (process.env.GEMINI_API_KEY || '').trim();
}

function getModel() {
    return (process.env.GEMINI_MODEL || DEFAULT_MODEL).trim();
}

function isGeminiConfigured() {
    const key = getApiKey();
    return key.length > 0 && !PLACEHOLDER_KEYS.has(key);
}

/**
 * Low-level Gemini JSON generation helper
 */
async function callGeminiJson(prompt) {
    if (!isGeminiConfigured()) {
        throw new Error('GEMINI_API_KEY is not configured in .env');
    }

    const model = getModel();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(getApiKey())}`;

    const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0.4
            }
        })
    });

    const data = await response.json();
    if (!response.ok || data.error) {
        const msg = data.error?.message || `HTTP ${response.status}`;
        throw new Error(`Gemini API Error: ${msg}`);
    }

    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
        throw new Error('Gemini API returned an empty response');
    }

    try {
        return JSON.parse(rawText);
    } catch (e) {
        // Strip markdown fences if model included them
        const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
        return JSON.parse(cleaned);
    }
}

const geminiService = {
    isConfigured: isGeminiConfigured,

    /**
     * 1. AI Job–Profile Match Score
     * Compares logged-in member profile against job posting requirements.
     */
    analyzeJobMatch: async ({ user, job }) => {
        const prompt = `You are a concise, constructive university career advisor.
Compare the candidate profile with the job posting below and return ONLY valid JSON matching this exact schema:
{
  "score": <integer 0-100>,
  "summary": "<1-2 sentence overall assessment>",
  "strengths": ["<strength 1>", "<strength 2>", "<strength 3>"],
  "gaps": ["<skill or experience to improve 1>", "<skill or experience to improve 2>"],
  "tip": "<1 actionable tip to strengthen their application>"
}

Candidate Profile:
- Name: ${user.name}
- Role: ${user.role}
- Department / Major: ${user.department || 'Not specified'}
- Company / Experience: ${user.company || 'Not specified'}
- Graduation Year: ${user.graduation_year || 'Not specified'}
- Bio: ${user.bio || 'Not provided'}

Job Posting:
- Title: ${job.title}
- Company: ${job.company}
- Employment Type: ${job.employment_type || 'Not specified'}
- Experience Level: ${job.experience_level || 'Not specified'}
- Location: ${job.location || 'Not specified'}
- Description: ${job.description || 'Not provided'}
- Requirements: ${job.requirements || 'Not provided'}`;

        const result = await callGeminiJson(prompt);
        const clampedScore = Math.max(0, Math.min(100, Math.round(Number(result.score) || 70)));

        return {
            score: clampedScore,
            summary: result.summary || 'Good alignment with this opportunity.',
            strengths: Array.isArray(result.strengths) ? result.strengths.slice(0, 4) : [],
            gaps: Array.isArray(result.gaps) ? result.gaps.slice(0, 3) : [],
            tip: result.tip || ''
        };
    },

    /**
     * 2. AI Interview Prep Questions
     * Generates 5 tailored technical & behavioral interview questions with concise tips.
     */
    generateInterviewQuestions: async ({ job }) => {
        const prompt = `You are an expert technical recruiter and hiring manager.
Generate exactly 5 realistic interview questions tailored to the job posting below (3 Technical and 2 Behavioral).
Return ONLY valid JSON matching this exact schema:
{
  "questions": [
    {
      "type": "Technical" | "Behavioral",
      "question": "<clear, specific interview question>",
      "tip": "<1 concise sentence explaining what a strong answer should highlight>"
    }
  ]
}

Job Posting:
- Title: ${job.title}
- Company: ${job.company}
- Employment Type: ${job.employment_type || 'Not specified'}
- Experience Level: ${job.experience_level || 'Not specified'}
- Description: ${job.description || 'Not provided'}
- Requirements: ${job.requirements || 'Not provided'}`;

        const result = await callGeminiJson(prompt);
        const questions = Array.isArray(result.questions) ? result.questions.slice(0, 5) : [];

        return { questions };
    },

    /**
     * 3. Global Career AI Q&A
     * Answers free-form career or platform job questions using live open jobs & optional user profile.
     */
    askCareerAssistant: async ({ question, user, jobs }) => {
        const jobsSummary = (jobs || []).slice(0, 15).map(j =>
            `- [#${j.id}] ${j.title} at ${j.company} (${j.location || 'Remote/Any'}, ${j.employment_type || ''}, ${j.experience_level || ''})`
        ).join('\n');

        const userSummary = user
            ? `User: ${user.name}, Role: ${user.role}, Department: ${user.department || 'N/A'}, Company: ${user.company || 'N/A'}, Bio: ${user.bio || 'N/A'}`
            : 'User: Guest visitor (not signed in)';

        const prompt = `You are a concise, helpful Alumni Platform Career Assistant.
Answer the user's question in the same language they asked (Turkish or English), in at most 4 short sentences or bullet points.
Reference relevant open jobs from the platform list below when helpful.
Return ONLY valid JSON matching this exact schema:
{
  "answer": "<concise helpful answer>",
  "recommendedJobIds": [<optional array of matching job IDs from the list, max 3>]
}

${userSummary}

Current Open Jobs on Platform:
${jobsSummary || 'No open jobs listed.'}

User Question:
${question}`;

        const result = await callGeminiJson(prompt);
        return {
            answer: result.answer || 'I could not generate an answer right now. Please try rephrasing your question.',
            recommendedJobIds: Array.isArray(result.recommendedJobIds) ? result.recommendedJobIds.slice(0, 3) : []
        };
    }
};

module.exports = geminiService;
