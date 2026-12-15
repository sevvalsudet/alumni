// services/githubService.js
// Live GitHub REST API integration with 15-minute in-memory caching

const CACHE_TTL_MS = 15 * 60 * 1000;
const cache = new Map();

function extractGitHubUsername(githubUrl) {
    if (!githubUrl || typeof githubUrl !== 'string') return null;
    const trimmed = githubUrl.trim();
    if (!trimmed) return null;

    // Handle full URLs like https://github.com/username or github.com/username/
    const urlMatch = trimmed.match(/github\.com\/([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?)/i);
    if (urlMatch && urlMatch[1]) return urlMatch[1];

    // Handle bare @username or username
    const bare = trimmed.replace(/^@/, '');
    if (/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(bare)) return bare;

    return null;
}

async function fetchGitHubProfileSummary(githubUrl) {
    const username = extractGitHubUsername(githubUrl);
    if (!username) {
        return { available: false, reason: 'No valid GitHub username found.' };
    }

    const cacheKey = username.toLowerCase();
    const cached = cache.get(cacheKey);
    if (cached && (Date.now() - cached.ts) < CACHE_TTL_MS) {
        return cached.data;
    }

    const headers = {
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'IstanbulUniversity-Alumni-Platform'
    };
    if (process.env.GITHUB_TOKEN) {
        headers['Authorization'] = `Bearer ${process.env.GITHUB_TOKEN}`;
    }

    const [userRes, reposRes] = await Promise.all([
        fetch(`https://api.github.com/users/${encodeURIComponent(username)}`, { headers }),
        fetch(`https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=updated&per_page=10`, { headers })
    ]);

    if (userRes.status === 404) {
        const notFound = { available: false, username, reason: 'GitHub user not found.' };
        cache.set(cacheKey, { ts: Date.now(), data: notFound });
        return notFound;
    }

    if (!userRes.ok) {
        throw new Error(`GitHub API returned HTTP ${userRes.status}`);
    }

    const ghUser = await userRes.json();
    const ghRepos = reposRes.ok ? await reposRes.json() : [];
    const ownRepos = Array.isArray(ghRepos) ? ghRepos.filter(r => !r.fork) : [];
    const repoList = ownRepos.length > 0 ? ownRepos : (Array.isArray(ghRepos) ? ghRepos : []);

    // Compute top languages
    const langCounts = {};
    let totalStars = 0;
    repoList.forEach(r => {
        totalStars += Number(r.stargazers_count) || 0;
        if (r.language) {
            langCounts[r.language] = (langCounts[r.language] || 0) + 1;
        }
    });

    const topLanguages = Object.entries(langCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([lang]) => lang);

    const featuredRepos = [...repoList]
        .sort((a, b) => (b.stargazers_count || 0) - (a.stargazers_count || 0))
        .slice(0, 3)
        .map(r => ({
            name: r.name,
            description: r.description || '',
            language: r.language || '',
            stars: Number(r.stargazers_count) || 0,
            url: r.html_url
        }));

    const summary = {
        available: true,
        username: ghUser.login || username,
        name: ghUser.name || ghUser.login || username,
        profileUrl: ghUser.html_url || `https://github.com/${username}`,
        avatarUrl: ghUser.avatar_url || '',
        bio: ghUser.bio || '',
        publicRepos: Number(ghUser.public_repos) || 0,
        followers: Number(ghUser.followers) || 0,
        totalStars,
        topLanguages,
        featuredRepos
    };

    cache.set(cacheKey, { ts: Date.now(), data: summary });
    return summary;
}

module.exports = {
    extractGitHubUsername,
    fetchGitHubProfileSummary
};
