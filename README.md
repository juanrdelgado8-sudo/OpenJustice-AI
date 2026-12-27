# OpenJustice AI — Courtroom Practice prototype

A mobile-friendly, installable Progressive Web App (PWA) for beginner practice of a fictional U.S. criminal initial appearance.

## Included in this first prototype
- Six scripted judge prompts
- Three response choices per prompt
- Immediate feedback and explanations
- English and Spanish text
- Browser text-to-speech for judge prompts
- End-of-session score and downloadable text report
- General, federal-concepts, and Texas-concepts selector (the latter two are labels only in this prototype; dialogue is not yet jurisdiction-specific)
- Offline cache after first successful load

## Run locally
Serve this folder over HTTP (service workers do not work from a direct `file://` URL). For example, use GitHub Pages after uploading the files.

## Publish with GitHub Pages
1. Create a new repository named `OpenJustice-AI`.
2. Upload the contents of this folder to the repository root (not the ZIP file itself).
3. In the repository, open **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**.
5. Select `main` and `/ (root)`, then save.
6. Wait for GitHub Pages to publish the site. Open the published URL on the phone.
7. In Chrome, use **⋮ → Add to Home screen** or **Install app** if offered.

## Important limitations
- This is a scripted educational prototype, not a live generative AI system.
- It does not access legal databases, verify current law, provide case-specific legal advice, or generate court filings.
- The federal and Texas options do not yet change the legal rules or dialogue. Jurisdiction-specific content must be researched and reviewed before it is added.
- Speech uses the device/browser's built-in text-to-speech. Voice recognition and two-way live voice are not included.
- The downloadable report is a practice summary, not an official transcript.
- Do not enter real names, case numbers, discovery, or confidential information.
- Court procedures vary. Users should consult qualified counsel and official court resources.

## Next engineering milestones
1. Add verified jurisdiction-specific procedure content with source citations and effective dates.
2. Add a reviewed legal safety layer for plea, waiver, counsel, bond, and interpreter topics.
3. Add accessible speech input and spoken responses.
4. Add a secure backend only after privacy, retention, and threat-model design.
5. Add automated tests and accessibility review.

Cloudflare Workers Builds is connected to this repository.

Cloudflare Workers deployment trigger: repository connection verified.
