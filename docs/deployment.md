# Deployment

## Platform: GitHub Pages
## URL: https://firaci.github.io/Trickcal-chibi/
## Repository: https://github.com/FIRaci/Trickcal-chibi
## Deploy Command: `git push origin main`
## Environment Variables: None (Client-side WebGL & Spine 4.1 Player)
## Local Server: `python server.py` (Local CORS proxy & model downloader)
## Setup Steps:
1. Push code to `main` branch.
2. In GitHub repository **Settings -> Pages**:
   - Source: **GitHub Actions** (Workflow `.github/workflows/pages.yml`).
3. The site will be built and deployed automatically to `https://firaci.github.io/Trickcal-chibi/`.
