# karstengielis.be

Personal website for Karsten Gielis, hosted on GitHub Pages.

## Directory Layout

- `index.html` — Main portfolio page and HLE benchmark visualization
- `assets/css/modern.css` — Site stylesheet
- `assets/pdf/PHD_Karsten.pdf` — PhD thesis PDF
- `images/` — Profile and background images
- `thesis/index.html` — Redirect page to the PhD thesis PDF
- `CNAME` — Custom domain configuration (`www.karstengielis.be`)
- `.nojekyll` — Disables GitHub Pages Jekyll processing

## Local Preview

Serve the repository root with any static HTTP server, for example:

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000` in your browser.

## CSS Cache-Busting

`index.html` loads the stylesheet with a version query string (`assets/css/modern.css?v=4`). Increment `?v=N` whenever `assets/css/modern.css` changes so returning visitors receive the updated styles.
