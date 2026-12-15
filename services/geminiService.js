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
 * Low-level Gemini JSON generation helper (with automatic retry on transient 429/503 spikes)
 */
async function callGeminiJson(prompt) {
    if (!isGeminiConfigured()) {
        throw new Error('GEMINI_API_KEY is not configured in .env');
    }

    const model = getModel();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(getApiKey())}`;

    let lastError = null;
    for (let attempt = 0; attempt < 3; attempt++) {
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
            lastError = new Error(`Gemini API Error: ${msg}`);
            const isTransient = response.status === 429 || response.status === 503 || /high demand|overloaded|try again/i.test(msg);
            if (isTransient && attempt < 2) {
                await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
                continue;
            }
            throw lastError;
        }

        const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) {
            throw new Error('Gemini API returned an empty response');
        }

        try {
            return JSON.parse(rawText);
        } catch (e) {
            const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
            return JSON.parse(cleaned);
        }
    }
    throw lastError || new Error('Gemini API request failed');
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
     * 3. Global Career AI Q&A (Multi-Turn + Full Platform Context)
     * Answers free-form career, job, mentor, or announcement questions using live platform data.
     */
    askCareerAssistant: async ({ question, history = [], user, jobs = [], members = [], announcements = [] }) => {
        const jobsSummary = (jobs || []).slice(0, 60).map(j =>
            `- [#${j.id}] ${j.title} @ ${j.company} (${j.location || 'Remote'}, ${j.employment_type || ''}, ${j.experience_level || ''})`
        ).join('\n');

        const mentorsSummary = (members || [])
            .filter(m => m.role === 'Alumni')
            .slice(0, 65)
            .map(m => `- [#${m.id}] ${m.name} — ${m.job_title || 'Alumni'} @ ${m.company || 'N/A'} (${m.department || 'N/A'}, '${String(m.graduation_year || '').slice(-2)})`)
            .join('\n');

        const announcementsSummary = (announcements || []).slice(0, 35).map(a =>
            `- [#${a.id}] ${a.title} (${a.category || 'General'})`
        ).join('\n');

        const userSummary = user
            ? `Current User: ${user.name}, Role: ${user.role}, Department: ${user.department || 'N/A'}, Company: ${user.company || 'N/A'}, Graduation: ${user.graduation_year || 'N/A'}, Bio: ${user.bio || 'N/A'}`
            : 'Current User: Guest visitor (not signed in)';

        const historyBlock = Array.isArray(history) && history.length > 0
            ? 'Recent Conversation History:\n' + history.slice(-6).map(h =>
                `${h.role === 'assistant' ? 'Assistant' : 'User'}: ${String(h.text || '').slice(0, 400)}`
            ).join('\n')
            : '';

        const prompt = `You are a concise, helpful Alumni Platform Career Assistant.
Answer the user's question in the SAME language they asked (Turkish or English), in at most 5 short sentences or concise bullet points.
Use the live platform data below (open jobs, alumni mentors, and announcements) whenever relevant, and respect the recent conversation history for follow-up questions.
Return ONLY valid JSON matching this exact schema:
{
  "answer": "<concise helpful answer>",
  "recommendedJobIds": [<optional array of matching job IDs from Open Jobs, max 3>],
  "recommendedUserIds": [<optional array of matching alumni IDs from Alumni Mentors, max 3>],
  "recommendedAnnouncementIds": [<optional array of matching announcement IDs from Announcements, max 2>]
}

${userSummary}

${historyBlock}

Open Jobs on Platform:
${jobsSummary || 'No open jobs listed.'}

Alumni Mentors on Platform:
${mentorsSummary || 'No alumni listed.'}

Platform Announcements:
${announcementsSummary || 'No announcements listed.'}

Latest User Question:
${question}`;

        const result = await callGeminiJson(prompt);
        return {
            answer: result.answer || 'I could not generate an answer right now. Please try rephrasing your question.',
            recommendedJobIds: Array.isArray(result.recommendedJobIds) ? result.recommendedJobIds.slice(0, 3) : [],
            recommendedUserIds: Array.isArray(result.recommendedUserIds) ? result.recommendedUserIds.slice(0, 3) : [],
            recommendedAnnouncementIds: Array.isArray(result.recommendedAnnouncementIds) ? result.recommendedAnnouncementIds.slice(0, 2) : []
        };
    },

    /**
     * 4. AI Cover Letter / Application Message Generator
     */
    generateCoverLetter: async ({ user, job, tone = 'professional' }) => {
        const prompt = `You are a university career coach helping a candidate write a concise, authentic application cover note.
Write a ready-to-send cover letter / application message (2 short paragraphs, ~110-150 words) tailored to the candidate and job below.
Tone: ${tone}.
Return ONLY valid JSON matching this exact schema:
{
  "subject": "<short email/application subject line>",
  "message": "<concise 2-paragraph application message ready to copy and send>"
}

Candidate Profile:
- Name: ${user.name}
- Role: ${user.role}
- Department: ${user.department || 'Not specified'}
- Company / Experience: ${user.company || 'Not specified'}
- Graduation Year: ${user.graduation_year || 'Not specified'}
- Bio: ${user.bio || 'Not provided'}

Target Job:
- Title: ${job.title}
- Company: ${job.company}
- Location: ${job.location || 'Not specified'}
- Type: ${job.employment_type || 'Not specified'}
- Description: ${job.description || 'Not provided'}
- Requirements: ${job.requirements || 'Not provided'}`;

        const result = await callGeminiJson(prompt);
        return {
            subject: result.subject || `Application for ${job.title} at ${job.company}`,
            message: result.message || ''
        };
    },

    /**
     * 5. AI Alumni Networking / Mentorship Outreach Draft
     */
    generateNetworkingMessage: async ({ sender, targetUser }) => {
        const senderBlock = sender
            ? `- Name: ${sender.name}\n- Role: ${sender.role}\n- Department: ${sender.department || 'Not specified'}\n- Graduation Year: ${sender.graduation_year || 'Not specified'}\n- Bio: ${sender.bio || 'Not provided'}`
            : '- Role: Fellow Alumni University Student / Member';

        const prompt = `You are a university networking advisor.
Write a warm, respectful, concise outreach message (1 short paragraph, ~70-100 words) that the sender can send to this alumni member to request career advice or a brief coffee chat.
Return ONLY valid JSON matching this exact schema:
{
  "subject": "<short friendly subject line>",
  "message": "<concise outreach message ready to copy and send>"
}

Sender:
${senderBlock}

Recipient (Alumni Member):
- Name: ${targetUser.name}
- Role: ${targetUser.role}
- Department: ${targetUser.department || 'Not specified'}
- Graduation Year: ${targetUser.graduation_year || 'Not specified'}
- Current Title: ${targetUser.job_title || 'Not specified'}
- Company: ${targetUser.company || 'Not specified'}
- Bio: ${targetUser.bio || 'Not provided'}`;

        const result = await callGeminiJson(prompt);
        return {
            subject: result.subject || `Connecting from Alumni University Network`,
            message: result.message || ''
        };
    },

    /**
     * 6. AI Announcement Summarizer & Action Checklist
     */
    summarizeAnnouncement: async ({ announcement }) => {
        const prompt = `You are a concise university communications assistant.
Summarize the announcement below into a clear takeaway and 3 short bullet points with an actionable next step.
Respond in the same language as the announcement (English or Turkish).
Return ONLY valid JSON matching this exact schema:
{
  "headline": "<1-sentence crisp summary>",
  "keyPoints": ["<point 1>", "<point 2>", "<point 3>"],
  "actionTip": "<1 practical next step for students or alumni>"
}

Announcement:
- Title: ${announcement.title}
- Category: ${announcement.category || 'General'}
- Content: ${announcement.content || ''}`;

        const result = await callGeminiJson(prompt);
        return {
            headline: result.headline || announcement.title,
            keyPoints: Array.isArray(result.keyPoints) ? result.keyPoints.slice(0, 4) : [],
            actionTip: result.actionTip || ''
        };
    },

    /**
     * 7. AI Admin Announcement Draft Generator
     */
    draftAdminAnnouncement: async ({ topic, category = 'General' }) => {
        const prompt = `You are an official Alumni Relations communications editor.
Draft a polished, concise university alumni announcement based on the topic and category below.
Match the language of the topic (Turkish or English).
Return ONLY valid JSON matching this exact schema:
{
  "title": "<clear, engaging announcement title>",
  "category": "${category}",
  "content": "<well-structured 2-paragraph announcement body ready to publish>"
}

Topic: ${topic}
Category: ${category}`;

        const result = await callGeminiJson(prompt);
        return {
            title: result.title || topic,
            category: result.category || category,
            content: result.content || ''
        };
    },

    /**
     * 8. AI Profile Bio Generator
     */
    generateProfileBio: async ({ name, role, department, graduation_year, company, job_title, open_to_mentoring }) => {
        const prompt = `You are a professional career branding writer for the Istanbul University Alumni Network.
Write a crisp, natural, first-person professional bio (2-3 sentences, ~45-70 words) suitable for a university alumni directory profile.
Avoid clichés and buzzword overload. Keep it authentic, warm, and confident.
Return ONLY valid JSON matching this exact schema:
{
  "bio": "<2-3 sentence first-person professional bio>"
}

Member Details:
- Name: ${name || 'Member'}
- Role: ${role || 'Alumni'}
- Academic Department: ${department || 'Istanbul University'}
- Graduation Year: ${graduation_year || 'Not specified'}
- Current Title: ${job_title || 'Not specified'}
- Current Company / Organization: ${company || 'Not specified'}
- Open to Mentoring: ${open_to_mentoring ? 'Yes (mention openness to mentoring students/alumni naturally in the final clause)' : 'No'}`;

        const result = await callGeminiJson(prompt);
        return {
            bio: (result.bio || '').trim()
        };
    },

    /**
     * 9. AI Skill-Gap & CV Coach
     */
    analyzeSkillGap: async ({ user, job, resumeText = '' }) => {
        const prompt = `You are an expert technical recruiter and career coach at Istanbul University.
Analyze how well the candidate's profile and optional CV/experience summary prepare them for the target job, and provide actionable skill-gap coaching.
Return ONLY valid JSON matching this exact schema:
{
  "readinessScore": <integer 0-100>,
  "strengths": ["<concrete strength 1>", "<concrete strength 2>", "<concrete strength 3>"],
  "gaps": [
    { "skill": "<missing or weaker skill 1>", "why": "<1 short sentence why it matters for this role>", "howToBridge": "<1 concrete action/project/resource>" },
    { "skill": "<missing or weaker skill 2>", "why": "<1 short sentence>", "howToBridge": "<1 concrete action>" },
    { "skill": "<missing or weaker skill 3>", "why": "<1 short sentence>", "howToBridge": "<1 concrete action>" }
  ],
  "resumeTips": ["<specific CV bullet/framing tip 1>", "<specific CV bullet/framing tip 2>"]
}

Candidate Profile:
- Name: ${user.name}
- Role: ${user.role}
- Department: ${user.department || 'Not specified'}
- Graduation Year: ${user.graduation_year || 'Not specified'}
- Current Company: ${user.company || 'Not specified'}
- Bio: ${user.bio || 'Not provided'}
- Extra Skills / CV Notes: ${resumeText ? resumeText.slice(0, 1500) : 'None provided'}

Target Job Posting:
- Title: ${job.title}
- Company: ${job.company}
- Location: ${job.location || 'Not specified'}
- Description: ${job.description || 'Not provided'}`;

        const result = await callGeminiJson(prompt);
        return {
            readinessScore: Math.max(0, Math.min(100, Number(result.readinessScore) || 70)),
            strengths: Array.isArray(result.strengths) ? result.strengths.slice(0, 4) : [],
            gaps: Array.isArray(result.gaps) ? result.gaps.slice(0, 3) : [],
            resumeTips: Array.isArray(result.resumeTips) ? result.resumeTips.slice(0, 3) : []
        };
    }
};

module.exports = geminiService;
