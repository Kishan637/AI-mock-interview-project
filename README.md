# IntervuePrep — AI-Powered Mock Interview & Resume Studio

An intelligent, full-stack mock interview and resume diagnostics application combining **Google Gemini AI** (`@google/genai`), **NLP TF-IDF & Cosine Similarity** evaluation, **PDF/DOCX resume parsing**, **voice speech-to-text**, and **SQLite** persistence.

---

## Architecture & Directory Structure

```
.
├── server.ts                         # Express backend + Vite middleware + REST API
├── server/
│   ├── db.ts                         # SQLite schema & connection (node:sqlite)
│   ├── auth.ts                       # Password hashing (bcryptjs) + HMAC cookie auth
│   └── services/
│       ├── geminiService.ts          # Server-side Google Gemini API integration
│       ├── resumeParser.ts           # PDF (pdf-parse) & DOCX (mammoth) extraction
│       └── nlpEvaluator.ts           # TF-IDF vectorizer, cosine similarity & keyword checks
├── src/
│   ├── App.tsx                       # Root application & route controller
│   ├── api.ts                        # Typed frontend API client
│   ├── types.ts                      # Shared TypeScript interfaces
│   └── components/
│       ├── LandingPage.tsx           # Public overview & role catalog
│       ├── AuthView.tsx              # Candidate registration & sign-in
│       ├── WorkspaceLayout.tsx       # Persistent sidebar & top bar shell
│       ├── DashboardView.tsx         # Performance metrics & Recharts visualizations
│       ├── ResumeStudioView.tsx      # Resume upload, sample loader & AI diagnostics
│       ├── InterviewStudioView.tsx   # Role/difficulty setup, live interview, voice input
│       ├── ResultsReportView.tsx     # Comprehensive final report & Q&A review
│       ├── HistoryView.tsx           # Past sessions, comparison graph & filtering
│       └── ProfileView.tsx           # Account & password management
├── samples/                          # Built-in sample resumes for instant testing
├── uploads/resumes/                  # Secure per-session uploaded resume storage
├── database/interview.db             # Local SQLite database (auto-created on startup)
└── .env.example                      # Environment variable template
```

---

## Key Features

1. **Candidate Authentication & Profile Management**
   - Registration, login, logout, password hashing (`bcryptjs`), and HTTP-only signed session cookies stored against SQLite.
2. **Resume Upload & AI Diagnostics**
   - Upload `.pdf` or `.docx` resumes (up to 5 MB) or load built-in sample resumes.
   - Extracts candidate summary, education, categorized technical skills, soft skills, projects, internships, certifications, and work experience.
   - Generates an AI-estimated readiness score (with explicit guidance disclaimer), missing section alerts, project improvement tips, and compatibility scores across 6 engineering roles.
3. **Personalized Non-Repeating Question Generation**
   - Supports **Python Developer**, **Java Developer**, **Web Developer**, **AI/ML Engineer**, **Data Analyst**, and **Software Engineer** at **Beginner**, **Intermediate**, and **Advanced** difficulty levels.
   - Generates one question at a time across Technical, Resume-based, Project-based, Scenario-based, and HR categories while avoiding repetition.
4. **Text & Voice Mock Interview Room**
   - Built-in session & per-question timers, optional Web SpeechSynthesis "Read Aloud", and live Web SpeechRecognition microphone transcription into an editable answer box.
5. **Hybrid AI + NLP Evaluation Engine**
   - Combines Gemini conceptual grading (technical correctness, relevance, completeness, clarity) with server-side **TF-IDF Cosine Similarity** and keyword coverage—never treating lexical similarity alone as proof of factual accuracy.
6. **Performance Dashboard & Interview History**
   - Interactive Recharts score progression and category breakdown graphs, session history filtering, and full drill-down performance reports.

---

## Local Setup & Execution (VS Code / Windows / macOS / Linux)

### 1. Prerequisites
- **Node.js v22.13+** (includes built-in `node:sqlite`)
- **Google Gemini API Key** from [Google AI Studio](https://aistudio.google.com/)

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env` and add your credentials:
```env
GEMINI_API_KEY="your_actual_gemini_api_key"
SESSION_SECRET="replace-with-a-random-32-char-secret"
```
> **Security Note:** Never commit `.env` or expose `GEMINI_API_KEY` in client-side code. All Gemini requests run strictly inside `server/services/geminiService.ts`.

### 4. Run in Development
```bash
npm run dev
```
Open `http://localhost:3000` in your browser.

### 5. Production Build & Start
```bash
npm run build
npm start
```
