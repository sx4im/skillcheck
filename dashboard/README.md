# SkillCheck website

Static HTML, CSS, and browser JavaScript for the [SkillCheck CLI](https://www.skillcheck.page/). The site explains SkillCheck's evaluation method, includes an example report, and links to CLI installation and setup.

Deploy on Vercel with **Root Directory = `dashboard`** and **Framework Preset = Other**. Deployment needs no environment variables. Vercel serves the example report route from `index.html` and rewrites `/health` to a static JSON liveness response.

```bash
cd dashboard
npm ci
npm run typecheck
npm test
python3 -m http.server
```

Vercel applies the browser security headers in `vercel.json`. If you change an inline script in `index.html`, update its CSP hash and run `npm test`.
