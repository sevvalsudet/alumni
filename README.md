# Istanbul University Alumni Tracking & Networking Platform

A scalable, modern web application built for **Istanbul University** to bridge the gap between active students, graduates, and institutional administrators. The platform enables alumni and students to maintain lifelong connections, discover mentors, share verified career opportunities, manage job applications, download PDF CVs, and leverage an integrated **Google Gemini AI Career Assistant**.

> **Live Demo (DigitalOcean + Coolify):** [http://pesfqb26xyl62o55xejsqxfv.159.223.4.83.sslip.io](http://pesfqb26xyl62o55xejsqxfv.159.223.4.83.sslip.io)  
> **Live Swagger API Docs:** [http://pesfqb26xyl62o55xejsqxfv.159.223.4.83.sslip.io/api/swagger](http://pesfqb26xyl62o55xejsqxfv.159.223.4.83.sslip.io/api/swagger)  
> **Live Health Check:** [http://pesfqb26xyl62o55xejsqxfv.159.223.4.83.sslip.io/api/health](http://pesfqb26xyl62o55xejsqxfv.159.223.4.83.sslip.io/api/health)  
> **Brand & Design:** For visual identity and UI design tokens, see **[brand.md](brand.md)** and **[DESIGN.md](DESIGN.md)** *(RunwayML + Apple aesthetic synthesis)*.  
> **Data Architecture:** For database schemas and relational integrity, see **[ddd.md](ddd.md)**.

---

## Core Documentation & Design Standards

The project is governed by three primary source-of-truth documents:

| Document | Focus | Highlights & Links |
| :--- | :--- | :--- |
| **[brand.md](brand.md)** | **Brand Identity & Philosophy** | Brand values, soft pastel color palettes, typography scale, pill badges, and tone of voice. |
| **[DESIGN.md](DESIGN.md)** | **Technical Design System** | Synthesis of **[RunwayML](https://getdesign.md/runwayml/design-md)** (editorial pacing, solid black pills) & **[Apple](https://getdesign.md/apple/design-md)** (frosted-glass navigation, parchment `#F5F5F7`, SF Pro tight typography, museum tiles). |
| **[ddd.md](ddd.md)** | **Data Design Document** | Database schema, foreign key relations, constraints (`UNIQUE(user_id, job_id)`), and controller validations. |

---

## Features & Modules

### 1. Profile & Member Directory
- **Multi-Role System:** Distinct permission levels and experiences for Administrators, Alumni, and Students.
- **Open to Mentoring:** Alumni can toggle **Open to Mentoring** on their profile; students can filter mentors in one click (`Mentors` tab) on `/users`.
- **Profile Customization & Security:** Client-side compressed profile photo uploads (`256×256` JPEG), pastel-neutral monogram avatars, in-profile **Change Password** modal with email confirmation, and **AI Bio Generator** (`POST /api/ai/generate-bio`).
- **Live GitHub Activity & PDF CV:** Automatic live GitHub developer summary (repos, followers, languages, top repositories) via GitHub REST API and one-click **Download CV (PDF)** (`GET /users/:id/cv.pdf`) with Unicode Turkish character support.

### 2. Career Hub & Job Postings
- **Job & Internship Board:** Alumni and admins can publish career opportunities with salary, employment type, seniority levels, and official company logos.
- **Alumni → Admin Approval Flow:** Alumni-submitted listings enter `Pending` review and trigger automated Mailtrap emails upon Admin approval or rejection.
- **Filtering, Sorting & Bookmarks:** Search, employment-type filters, sort modes (`Newest`, `Oldest`, `Company A–Z`, `Title A–Z`, `Deadline Soonest`), and `localStorage` Saved Jobs tab.

### 3. Application Tracking & Evaluation
- **Candidate Submission:** Students and alumni can apply to postings with resumes and cover letters.
- **Many-to-Many (M:N) Relationship:** Users and Job Postings connect via the `applications` junction table.
- **Duplicate Prevention:** Enforces `UNIQUE(user_id, job_id)` constraint (returns `409 Conflict`).
- **Application Statuses:** `Pending`, `Reviewed`, `Interviewing`, `Accepted`, `Rejected`.

### 4. Announcements & Institutional Notices
- Categorized by topic (`General`, `Career`, `Academic`, `Event`, `Scholarship`) with editorial category cover photography, **Copy Link**, **Related Notices**, and Alumni → Admin approval moderation.

---

## Tech Stack

| Layer | Technology | Description |
| :--- | :--- | :--- |
| **Backend** | Node.js, Express.js v5 | Non-blocking, event-driven RESTful API & Web application |
| **Frontend / Views** | EJS (Embedded JavaScript), CSS3 | Apple-minimalist server-rendered interface with modal workflows |
| **Database** | MySQL 8.0 + JSON Persistence Fallback | Relational database with strict schema, foreign keys, and offline persistence |
| **External Services** | Mailtrap SMTP, Google Gemini AI, GitHub REST API, PDFKit | Transactional emails, context-aware AI assistant, live developer profiles & Unicode PDF CV generation |
| **Containerization** | Docker & Docker Compose | Reproducible, isolated environment deployed via Coolify on DigitalOcean |
| **API Docs & Testing**| Swagger UI (OpenAPI 3.0), Postman | Interactive documentation at `/api/swagger` |

---

## System Architecture: Layered MVC & External Services (Outservices)

The application follows a **Layered Architecture** that separates HTTP transport, authorization, business logic, data persistence, and outbound external service integrations (`services/`).

```mermaid
flowchart TD
    Client["Client (Browser / Postman / Swagger)"]

    subgraph PresentationLayer ["1. Presentation & Routing Layer"]
        Router["Express Routers (/users, /jobs, /applications, /announcements, /panel, /api/*)"]
        View["Views (EJS Templates & JSON REST Payloads)"]
    end

    subgraph MiddlewareLayer ["2. Middleware Layer"]
        Logger["Logger Middleware (Method, Route, Status, Duration)"]
        Parser["Body & Cookie Parsers (express.json, urlencoded, cookie-parser)"]
        Auth["Auth & RBAC Middleware (sessionMiddleware, requireAuth, requireRole)"]
    end

    subgraph ApplicationLayer ["3. Controller Layer"]
        Controller["Controllers (Validation, Flow Orchestration & Response Selection)"]
    end

    subgraph ServiceLayer ["4. Service & Outservices Layer"]
        MailService["Mail Service (Outbound Email Notifications)"]
        GeminiService["Gemini AI Service (Chat, Match, Bio, Skill-Gap & Tools)"]
        GitHubService["GitHub Service (Live Developer Profile & Repos)"]
        PdfService["PDF Service (Unicode CV Generator via PDFKit)"]
    end

    subgraph DataLayer ["5. Data Access / Model Layer"]
        Model["Models (Domain Queries, Constraints & Persistent Fallback)"]
        DB["MySQL 8.0 Database"]
    end

    subgraph ExternalServices ["External Services (Outservices)"]
        SMTP["Mailtrap Live SMTP Server"]
        GeminiAPI["Google Gemini AI API"]
        GitHubAPI["GitHub REST API v3"]
    end

    subgraph Guardians ["Error Guardians"]
        NotFound["404 Guardian (JSON 404 / Redirect to /404)"]
        ServerError["5xx Guardian (logs/error.logs & 500 View)"]
    end

    Client --> Logger --> Parser --> Auth --> Router --> Controller
    Controller <--> Model
    Model <--> DB
    Controller --> MailService --> SMTP
    Controller --> GeminiService --> GeminiAPI
    Controller --> GitHubService --> GitHubAPI
    Controller --> PdfService --> Client
    Controller --> View --> Client
    Router -.->|"Route Not Matched"| NotFound --> Client
    Controller -.->|"Unhandled Exception"| ServerError --> Client
```

### Architectural Layers Breakdown

| Layer | Directory / Files | Responsibility |
| :--- | :--- | :--- |
| **1. Presentation Layer** | `views/`, JSON responses | Renders server-side EJS templates (Apple + RunwayML UI) for web clients and structured JSON payloads for API consumers. |
| **2. Routing Layer** | `routes/`, `server.js` | Maps incoming HTTP verbs and paths to their corresponding auth guards and controllers. |
| **3. Middleware Layer** | `middlewares/` | Handles cross-cutting concerns: request logging, body/cookie parsing, session resolution, RBAC enforcement, and 404/5xx error handling. |
| **4. Controller Layer** | `controllers/` | Validates inputs, coordinates models and outbound services, and chooses HTTP status codes, redirects, or views. |
| **5. Service / Outservices Layer** | `services/` | Encapsulates integrations with external third-party systems so controllers remain decoupled from provider SDKs and transport protocols. |
| **6. Data Access / Model Layer** | `models/`, `config/db.js` | Manages relational SQL queries, schema constraints (`UNIQUE`, foreign keys), password hashing, and in-memory offline fallback. |
| **7. Infrastructure Layer** | `migrations/`, `docker-compose.yml`, `logs/` | Handles MySQL 8.0 schema migrations, Docker containerization, and persistent error logging. |

---

### External Services (Outservices)

To keep core domain logic clean and testable, all outbound third-party and document integrations are isolated under the **Services (`services/`)** layer:

| Service | Provider / Protocol | Status | Purpose & Trigger Events |
| :--- | :--- | :--- | :--- |
| **Mail Service** | Mailtrap Live SMTP (`services/mailService.js`, 5s timeout) | Active | Dispatches automated emails for sign-up email verification (24h SHA-256 hashed single-use token via `/verify-email` & rate-limited `/resend-verification`), password recovery & change confirmation, Alumni → Admin job/announcement approval & rejection notices, job application confirmations, and recruitment stage updates. |
| **Gemini AI Service** | Google Gemini API (`services/geminiService.js`) | Active | Powers the draggable, context-aware **Gemini Assistant** (`Chat`, `Match`, `Tools`) plus **Profile Bio Generator** (`POST /api/ai/generate-bio`), **Skill-Gap & CV Coach** (`POST /api/jobs/:id/ai-skill-gap`), **Interview Prep**, **Cover Note**, **Alumni Outreach**, **Announcement Summary**, and **Admin Notice Drafter**, with automatic retry on transient `429`/`503` spikes. |
| **GitHub Service** | GitHub REST API v3 (`services/githubService.js`) | Active | Fetches live developer summaries (`GET /api/users/:id/github`) for member profiles with a GitHub URL: public repo count, followers, top languages, and featured repositories with 15-minute in-memory caching. |
| **PDF CV Service** | PDFKit + Bundled Unicode Fonts (`services/pdfService.js`) | Active | Generates clean, downloadable Istanbul University Alumni CV PDFs (`GET /users/:id/cv.pdf`) with full Turkish glyph support (`Ş, ğ, ı, İ, ö, ü, ç`) across macOS and Linux/Docker environments. |

> **Extensibility Note:** All integrations under `services/` are decoupled from controller and model contracts so additional providers (e.g., Cloudinary storage, Google OAuth, or Upstash Redis caching) can be plugged in seamlessly.

---

## Enterprise Middleware Suite (Today's Work)

### 1. Logger Middleware (`middlewares/logger.js`)
Intercepts every incoming HTTP request and outputs a formatted log to the server terminal upon response completion:
```text
time 13:25:32 method POST route /api/users res. type 201 duration 15ms
time 13:25:32 method GET route /ok res. type 200 duration 4ms
time 13:25:32 method GET route /api/nonexistent res. type 404 duration 1ms
```

### 2. 404 Guardian Middleware (`middlewares/notFoundGuardian.js`)
Mounted at the end of all defined routes to gracefully handle unmapped or broken URLs:
* **API Requests (`/api/*`):** Returns structured `404 Not Found` JSON without breaking REST contracts:
  ```json
  {
    "success": false,
    "error": "Not Found",
    "message": "404 Guardian: Aradığınız API rotası bulunamadı -> [GET] /api/unknown",
    "statusCode": 404
  }
  ```
* **Web Browser Requests:** Redirects (`HTTP 302`) to the centralized generic `/404` page.

### 3. Generic 404 Error Page (`/404` & `views/404.ejs`)
Dedicated, responsive error page providing feedback on the broken route and clean navigation buttons to return to the home page or go back.

### 4. 5xx Guardian Middleware (`middlewares/serverErrorGuardian.js`)
Express 4-argument global error handler `(err, req, res, next)` catching uncaught server exceptions:
* Prevents process crashes and shields internal credentials and database connection strings from leakage.
* Returns `500 Internal Server Error` JSON for API requests.
* Renders `views/500.ejs` error page for web visitors.

### 5. Persistent Error Logging (`logs/error.logs`)
Whenever a 5xx error occurs, the 5xx Guardian automatically appends the incident record, timestamp, route, and full stack trace to `logs/error.logs` for audit and post-mortem debugging.

### 6. Route-Level Validation Middleware (`middlewares/validate.js`)
Mounted after authentication guards (`requireAuth` → `requireRole` → `validate(rules)` → controller) on write endpoints such as `POST /api/jobs` and `POST /api/users/:id/posted-jobs`, short-circuiting invalid payloads with `400 Bad Request` and structured `{"success": false, "error": "validation failed", "fields": {...}}`.

### 7. Health Check & CI Gate (`/api/health` & `.github/workflows/ci.yml`)
- `GET /api/health` reports `status`, `uptime`, `timestamp`, and service `checks` (`storage`, `database`, `mail`, `gemini`), returning `503 Service Unavailable` when a required external check fails.
- `.github/workflows/ci.yml` runs on every push and pull request to `main` (10-minute timeout), builds the single `Dockerfile`, boots the container on `0.0.0.0:$PORT`, and verifies `/api/health` returns `200 OK`.

---

## Authentication, Session & Role-Based Access Control (RBAC)

The platform features an enterprise-grade authentication and authorization engine built in strict compliance with the **Domain-Driven Design (DDD)** specification.

### 1. Dual-Mode Authentication Architecture
The platform accommodates both traditional browser sessions and stateless API clients:
* **Web UI (Session Cookies):** Upon login (`POST /login`), the server issues an encrypted, signed HTTP cookie named `alumni_session` with `HttpOnly: true`, `SameSite: Lax`, and a 7-day expiration; sign-out uses a `POST /logout` form.
* **REST API (Bearer Tokens):** API clients authenticate via `POST /api/login` (or `POST /api/auth/login`) and pass `Authorization: Bearer <token>`, inspect the current profile without password hashes via `GET /api/me`, and receive uniform `401 {"success": false, "error": "Invalid email or password."}` responses for both unknown emails and wrong passwords (preventing user enumeration).
* **Cryptographic Signatures & Timing-Safe Password Hashing:**
  - Sessions and API tokens are signed using **HMAC SHA-256** with base64url encoding, ensuring tamper-proof integrity without external JWT dependencies.
  - Passwords are encrypted using Node.js native `crypto.scryptSync` with unique cryptographic salts and verified via `crypto.timingSafeEqual`; `password_hash` is stripped from all API responses.
  - New registrations require email verification (`/verify-email?token=...`, 24-hour SHA-256 hashed single-use token; unverified logins return `403`).

---

### 2. User Roles & Capabilities Archetype

| Role Archetype | Primary Domain Objectives | Key Permissions & Capabilities |
| :--- | :--- | :--- |
| **`Student`** | Career discovery & skill advancement | • Browse published jobs and submit applications.<br>• Track personal application stages in real-time.<br>• Restricted from posting jobs or elevating system roles. |
| **`Alumni`** | Hiring talent & mentorship | • Publish and manage job openings (`POST /jobs`).<br>• Review candidate submissions for own published listings.<br>• Track applicant pipelines with live candidate counters. |
| **`Admin`** | Governance, moderation & compliance | • Full CRUD governance across `users`, `jobs`, `applications`, and `announcements`.<br>• Elevate or demote user roles (`POST /panel/users/:id/role`).<br>• Access the centralized **Alumni Control Panel** (`/panel`). |

---

### 3. Role-Based Access Control (RBAC) Matrix

| Entity Domain | Operation | Student | Alumni | Admin | Guard Middleware |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **`Authentication`** | Register / Login | ✅ (Guest) | ✅ (Guest) | ✅ (Guest) | `requireGuest` |
| **`Profile`** | Edit Own Profile | ✅ | ✅ | ✅ | `requireAuth`, `requireSelfOrAdmin` |
| | Elevate User Role | ❌ | ❌ | ✅ | `requireAuth`, `requireAdmin` |
| | Delete Account | ❌ | ❌ | ✅ | `requireAuth`, `requireAdmin` |
| **`Jobs`** | Browse Listings | ✅ | ✅ | ✅ | Public |
| | Publish Opening | ❌ | ✅ | ✅ | `requireAuth`, `requireAlumniOrAdmin` |
| | Toggle Active / Delete | ❌ | ✅ (Own) | ✅ (Any) | `requireAuth`, `requireAlumniOrAdmin` |
| **`Applications`** | Submit Application | ✅ | ✅ | ✅ | `requireAuth` |
| | View Own Submissions | ✅ | ✅ | ✅ | `requireAuth`, `requireSelfOrAdmin` |
| | Update Stage (Review) | ❌ | ✅ (Own Jobs) | ✅ (Any) | `requireAuth`, `requireAlumniOrAdmin` |
| **`Announcements`** | Browse Newsroom | ✅ | ✅ | ✅ | Public |
| | Submit for Approval | ❌ | ✅ (`Pending`) | ✅ (Direct) | `requireAuth`, `requireAlumniOrAdmin` |
| | Approve / Edit / Delete | ❌ | ❌ | ✅ | `requireAuth`, `requireAdmin` |
| **`Admin Panel`**| Access `/panel` | ❌ | ❌ | ✅ | `requireAuth`, `requireAdmin` |

---

### 4. Modular Auth Middleware Suite (`middlewares/authMiddleware.js`)

1. **`sessionMiddleware` (Global Context Injector):**
   Runs on every incoming request. Inspects `req.cookies['alumni_session']` or `Authorization: Bearer <token>`, validates HMAC signature, and populates `req.user` and EJS templates via `res.locals.currentUser`, `res.locals.isAuthenticated`, `res.locals.isAdmin`, `res.locals.isAlumni`, and `res.locals.isStudent`.
2. **`requireAuth` (Authentication Guard):**
   Guards protected endpoints. For web requests, remembers the requested destination and redirects to `/login?returnTo=...`. For API requests, returns `401 Unauthorized` JSON.
3. **`requireGuest` (Guest Guard):**
   Prevents authenticated users from seeing `/login` and `/register`, redirecting them directly to their personal profile (`/users/:id`).
4. **`requireRole(...allowedRoles)` (RBAC Authorization Factory):**
   Validates whether `req.user.role` matches the allowed role set. Rejects unauthorized attempts with `403 Forbidden` JSON (API) or renders the customized Apple-styled [`views/403.ejs`](views/403.ejs) error page (Web).
   - Semantic aliases: `requireAdmin`, `requireAlumniOrAdmin`, `requireStudentOrAdmin`.
5. **`requireSelfOrAdmin(idParamKey)` (Ownership & Privacy Guard):**
   Guarantees that a user can only view or modify their own sensitive resources (such as private job applications or profile attributes), while giving Administrators global oversight.

---

### 5. Admin Panel (`/panel`)
A dedicated administrative dashboard accessible strictly by `Admin` users:
* **Domain Metrics:** Live breakdown of Students, Alumni, Admins, active job listings, candidate pipelines, and newsroom notices.
* **Search, Pending-Only Filter & Pagination:** Instant search across all 4 tabs, `Pending Only` quick filter with pending submissions pinned to the top, 15-per-page pagination, and automatic tab persistence across form actions.
* **Approval Workflow:** One-click `Approve` / `Reject` moderation for Alumni-submitted jobs and announcements with automated email notifications.
* **Role & Pipeline Management:** One-click role updates (`Student` `Alumni` `Admin`), job `Active` / `Inactive` toggling, candidate stage management, and direct campus announcement publishing.

---

### 6. Role-Specific User Profiles & Dynamic Navigation

* **Dynamic Navigation (Navbar):**
  - **Guests:** See `Members`, `Jobs`, `Announcements`, `About`, `Log In`, and `Register`.
  - **Students:** See `Members`, `Jobs`, `Announcements`, `Applications`, `About`, plus user name with blue active indicator.
  - **Alumni:** See `Members`, `Jobs`, `My Postings`, `Applications`, `Announcements`, `API Docs`, plus user name with green active indicator.
  - **Admins:** See all sections plus a purple **`Panel `** navigation badge and elevated management controls.
* **Role-Specific Profile Pages (`/users/:id` & `/profile` / `/me`):**
  - **Student View:** Displays live **Application Pipeline Tracker** with real-time stage badges and dossier inspection.
  - **Alumni View:** Displays **Published Opportunities & Candidate Counts** with direct shortcuts to candidate dossiers.
  - **Admin View:** Displays **Governance Station** with shortcuts to platform registries.

---

### 7. Pre-Configured Test Credentials

For quick evaluation, the following pre-seeded demo accounts are available:

| Role | Email | Password | Access Highlights |
| :--- | :--- | :--- | :--- |
| **`Admin`** | *Restricted* | *Provided upon request* | Full system governance, `/panel` access, role elevation |
| **`Alumni`** | `sude@alumni.edu` | `password123` | Post jobs, review applicants, manage listings |
| **`Student`** | `raphael_ratke39@yahoo.com` | `password123` | Apply to openings, track application stages |

---

## Core API & Web Endpoint Mapping

| Method | Endpoint | Description | Guard / Protection | Status Codes |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/` | Main Unified Dashboard | Public | `200` |
| `GET` | `/login` / `POST /login` | User Authentication (Web Session) | `requireGuest` | `200`, `302`, `401` |
| `GET` | `/register` / `POST /register` | Member Registration (Web UI) | `requireGuest` | `200`, `302`, `400` |
| `GET` | `/logout` / `POST /logout` | End Active Session (Clear Cookie) | Authenticated | `302` |
| `GET` | `/profile` / `/me` | Jump to Current User Profile | `requireAuth` | `302` |
| `GET` | `/panel` | Centralized Alumni Governance Panel | `requireAdmin` | `200`, `403` |
| `POST`| `/panel/users/:id/role` | Elevate / Demote User Role (RBAC) | `requireAdmin` | `200`, `302`, `403` |
| `POST`| `/panel/jobs/:id/toggle` | Toggle Job Active / Inactive Status | `requireAdmin` | `200`, `302`, `403` |
| `POST`| `/panel/applications/:id/status`| Update Candidate Pipeline Stage | `requireAdmin` | `200`, `302`, `403` |
| `POST`| `/api/auth/register` | REST API User Registration | Public | `201`, `400` |
| `POST`| `/api/auth/login` | REST API Login (Issues Bearer Token) | Public | `200`, `401` |
| `POST`| `/api/auth/logout` | REST API Token Revocation | Authenticated | `200` |
| `GET` | `/api/panel/stats` | JSON Analytics for Governance Suite | `requireAdmin` | `200`, `403` |
| `GET` | `/api/health` | Server Health & Diagnostic Check | Public | `200` |
| `GET` | `/users` / `/api/users` | List all members (HTML / JSON) | Public | `200` |
| `GET` | `/users/:id` / `/api/users/:id`| Role-specific member profile | Public | `200`, `404` |
| `GET` | `/users/:id/edit` | Edit member profile form | `requireSelfOrAdmin` | `200`, `403` |
| `POST`| `/users/:id/update` | Update member attributes | `requireSelfOrAdmin` | `302`, `403` |
| `GET` | `/users/:id/applications` | User's private job submissions | `requireSelfOrAdmin` | `200`, `403` |
| `GET` | `/users/:id/jobs` | User's published job opportunities | Public | `200`, `404` |
| `GET` | `/jobs` / `/api/jobs` | Browse career opportunities | Public | `200` |
| `GET` | `/jobs/:id` / `/api/jobs/:id` | View job details & requirements | Public | `200`, `404` |
| `POST`| `/jobs` / `/api/jobs` | Publish a new job opportunity | `requireAlumniOrAdmin` | `201`, `403` |
| `GET` | `/jobs/:id/applications` | Review applicants of a posting | Public / Protected | `200`, `404` |
| `GET` | `/applications` / `/api/applications` | Applications pipeline view | `requireAuth` | `200`, `401` |
| `POST`| `/applications` | Apply for an open position | `requireAuth` | `302`, `401`, `409` |
| `GET` | `/announcements` | Institutional announcements board | Public | `200` |
| `POST`| `/announcements` | Publish campus announcement | `requireAdmin` | `302`, `403` |
| `GET` | `/404` | Generic 404 Not Found Page | Public | `404` |
| `GET` | `/api/swagger` | OpenAPI Interactive Documentation | Public | `200` |

---

## Data Design Documentation (DDD)

Comprehensive database architecture, relational entity diagrams, constraints, and validation rules are documented in **[`ddd.md`](ddd.md)**.

### Entity-Relationship Architecture (M:N via Junction Table)
```mermaid
erDiagram
    USERS ||--o{ ANNOUNCEMENTS : "publishes"
    USERS ||--o{ APPLICATIONS : "m_applications"
    JOB_POSTINGS ||--o{ APPLICATIONS : "n_applications"
    USERS ||--o{ EVENTS : "organizes"
    USERS ||--o{ EVENT_ATTENDEES : "registers"
    EVENTS ||--o{ EVENT_ATTENDEES : "includes"
```
> **Rule:** `USERS` and `JOB_POSTINGS` are **never directly connected**. They connect strictly through the **`APPLICATIONS` junction table** ($M:N$).

---

## Project Structure

```text
alumni/
├── config/                   # Database pool & connection configuration
│   └── db.js                        # MySQL2 connection pool with offline fallback
├── controllers/              # Application logic & HTTP status orchestrators
│   ├── authController.js            # Authentication, registration & session controller
│   ├── panelController.js           # Centralized Alumni & Admin Governance Panel
│   ├── apiUserController.js         # REST API controller for users
│   ├── userController.js            # Web HTML controller for users
│   ├── apiJobPostingController.js   # REST API controller for job postings
│   ├── jobPostingController.js      # Web HTML controller for job postings
│   ├── apiApplicationController.js  # REST API controller for applications
│   ├── applicationController.js     # Web HTML controller for applications
│   ├── apiAnnouncementController.js # REST API controller for announcements
│   └── announcementController.js    # Web HTML controller for announcements
├── factories/                # Mock data generators (faker-js)
│   ├── userFactory.js               # User seed factory
│   ├── announcementFactory.js       # Announcement seed factory
│   └── jobPostingFactory.js         # Job posting seed factory
├── logs/                     # Persistent system and error archives
│   └── error.logs                   # Archived 5xx error logs with stack traces
├── middlewares/              # Express custom middleware suite
│   ├── authMiddleware.js            # Authentication & RBAC role guards (Session, Auth, Admin)
│   ├── logger.js                    # Terminal request-duration logger middleware
│   ├── notFoundGuardian.js          # 404 Guardian (JSON 404 & Web redirect)
│   └── serverErrorGuardian.js       # 5xx Guardian global error handler
├── migrations/               # Sequential SQL schema migrations
│   ├── 001_create_users_table.sql
│   ├── 002_create_announcements_table.sql
│   ├── 003_seed_initial_data.sql
│   ├── 004_create_job_postings_table.sql
│   ├── 005_create_applications_table.sql
│   └── 006_seed_job_postings.sql
├── models/                   # Data access layer & business rule validation
│   ├── userModel.js                 # User entity, password hash & relationships
│   ├── announcementModel.js         # Announcement entity
│   ├── jobPostingModel.js           # Job posting entity & relationships
│   └── applicationModel.js          # Application entity & constraints
├── routes/                   # Modular route declarations
│   ├── apiUserRoutes.js             # /api/users
│   ├── userRoutes.js                # /users
│   ├── apiJobPostingRoutes.js       # /api/jobs
│   ├── jobPostingRoutes.js          # /jobs
│   ├── apiApplicationRoutes.js      # /api/applications
│   ├── applicationRoutes.js         # /applications
│   ├── apiAnnouncementRoutes.js     # /api/announcements
│   └── announcementRoutes.js        # /announcements
├── services/                 # External services (Outservices) layer
│   ├── mailService.js               # Outbound Mailtrap SMTP transactional email service
│   └── geminiService.js             # Google Gemini AI Career Assistant (match score & interview prep)
├── views/                    # EJS dynamic HTML templates
│   ├── partials/                    # Shared reusable design components
│   │   ├── head.ejs                 # Shared tokens, typography & responsive styles
│   │   ├── navbar.ejs               # Dynamic role-based sticky navigation
│   │   └── footer.ejs               # Apple parchment footer
│   ├── index.ejs                    # Modern Apple & RunwayML homepage dashboard
│   ├── login.ejs                    # Apple minimalist sign in portal
│   ├── register.ejs                 # Segmented role registration portal
│   ├── panel.ejs                    # Centralized Alumni & Admin Governance Panel
│   ├── 403.ejs                      # 403 Forbidden RBAC access error view
│   ├── 404.ejs                      # 404 Guardian error page
│   ├── 500.ejs                      # 500 Server Error Guardian page
│   ├── users.ejs & userDetail.ejs   # User directory and role-specific profile views
│   ├── userEdit.ejs                 # User profile edit form with role lock
│   ├── jobs.ejs & jobDetail.ejs     # Job list and detail with quick-apply
│   ├── applications.ejs             # Application pipeline view
│   ├── applicationDetail.ejs        # Application review & status view
│   ├── announcements.ejs            # Announcements board view
│   └── announcementDetail.ejs       # Announcement detail view
├── scripts/                  # Database management scripts
│   ├── migrate.js                   # Automated migration runner
│   └── seed.js                      # Database seeder with factory integration
├── .env.example              # Public template for environment configuration
├── brand.md                  # Brand identity, typography & guidelines (see brand.md)
├── DESIGN.md                 # Design system tokens (RunwayML + Apple, see DESIGN.md)
├── ddd.md                    # Data Design Documentation (Source of Truth, see ddd.md)
├── docker-compose.yml        # Docker compose container setup
├── Dockerfile                # Docker image specification
├── package.json              # Project dependencies & scripts
├── server.js                 # Application bootstrap & middleware pipeline
└── README.md                 # Project guide & architecture documentation
```

---

## Getting Started

To spin up the entire system from scratch on any machine:

1. **Clone the repository:**
   ```bash
   git clone https://github.com/sevvalsudet/alumni.git
   cd alumni
   ```

2. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```

3. **Start with Docker Compose:**
   ```bash
   docker compose up --build
   ```

4. **Run migrations and seed data:**
   ```bash
   docker compose exec app npm run migrate
   docker compose exec app npm run seed
   ```

5. **Access the application:**
   - **Web UI:** [http://localhost:3000](http://localhost:3000)
   - **Interactive API Docs (Swagger):** [http://localhost:3000/api/swagger](http://localhost:3000/api/swagger)
   - **Health Check:** [http://localhost:3000/api/health](http://localhost:3000/api/health)

---

## License
This project is licensed under the [MIT License](LICENSE).
