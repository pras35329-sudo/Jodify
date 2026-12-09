# Jodify — Final Year Project Report (LaTeX)

VJTI black-book report for the Jodify B.Tech project.

## Compile

**Overleaf (easiest):** zip the `report/` folder → Overleaf → New Project → Upload Project.
Compiler: pdfLaTeX. Main file: `main.tex`. Compile twice so the contents, figure/table lists and cross-references fill in.

**Locally:** install MiKTeX or TeX Live, then from this folder:

```
pdflatex main.tex
pdflatex main.tex
```

No BibTeX step is needed; references are in `chapters/ch9_references.tex`.

## Before printing

Everything shown in **red [brackets]** is a placeholder. Search the `.tex` files for `\fillin` to find each one.

| What | Where |
|---|---|
| Guide name, designation, HOD name | `main.tex` (top: `\GuideName`, `\GuideDesignation`, `\HODName`) |
| Dates on statement, approval sheet, certificate | `frontmatter/` |
| Google Forms results (sample, percentages, interpretation) | `chapters/ch6_results.tex`, Section 6.1 |
| Google Forms question list | `chapters/appendix.tex`, Appendix A.1 |
| User-study numbers (or remove the section if not run) | `chapters/ch6_results.tex`, "User study" |
| ECDA paper's full title and authors (arXiv:2602.19689) | `chapters/ch9_references.tex` |
| DHS STATcompiler access date | `chapters/ch9_references.tex` |

For the final print, change the `\fillin` definition in `main.tex` to `\newcommand{\fillin}[1]{#1}` so the markers disappear.

## Figures

Charts and diagrams are drawn in LaTeX (TikZ/pgfplots) from the project's real numbers, so they need no image files.
Screenshots go in `figures/` with these exact names. Until a file exists, a red labelled box is shown in its place.

| File | Shows |
|---|---|
| `vjti_logo.png` | Institute logo on the title page |
| `survey_reasons.png` | Google Forms summary chart of reasons |
| `match_card.png` | Match card with the SHAP panel |
| `blueprint_view.png` | Life Blueprint comparison |
| `dowry_warning.png` | Anti-dowry warning in chat |
| `likes_page.png` | Likes page |
| `research_dashboard.png` | Research Lab dashboard |
| `onboarding.png`, `todays_matches.png`, `chat_stages.png`, `readiness.png`, `money_map.png`, `observatory.png` | Appendix D screens |

## Where the numbers come from

| Result | Source |
|---|---|
| Matching table (P@5, NDCG@5) and exposure Gini | `notebooks/01_matching_evaluation.ipynb`, rerun 2026-12-06 |
| Reciprocal ROC-AUC 0.646 | `services/ml/train.py` |
| ECDA live results | `docs/viva-notes.md` §23 |
| Safety classifier tables | `services/ml/models/safety_nlp_eval.json` |
| NFHS tables and scatter plot | `services/ml/observatory.py` on `data/nfhs_states.csv` |
| Test counts | `pytest` in `services/ml` (94 passed) |
