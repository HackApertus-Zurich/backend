"""Render technical_report.md to Placeholder_Report.pdf in the repo root (submission rule) (pandoc + headless Chromium)."""
import os, pathlib, shutil, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
CSS = """
@page { size: A4; margin: 16mm 16mm 18mm; }
body { max-width: none !important; margin: 0 !important; padding: 0 !important; font: 10pt/1.42 'Inter','Helvetica Neue',Arial,sans-serif; color:#14202E; }
h1 { font-size: 18pt; margin: 0 0 6pt; } h2 { font-size: 12.5pt; margin: 14pt 0 4pt; color:#2B6F8E; }
h3 { font-size: 10.5pt; margin: 10pt 0 3pt; } p, li { margin: 3pt 0; }
table { border-collapse: collapse; width: 100%; margin: 6pt 0; font-size: 9pt; }
th, td { border-bottom: 1px solid #d5dbe3; padding: 3pt 5pt; text-align: left; } th { background:#E4E9F0; }
code, pre { font: 8.5pt 'DejaVu Sans Mono', monospace; } pre { background:#F4F1EA; padding: 6pt; white-space: pre; font-size: 7.5pt; line-height: 1.25; overflow: hidden; }
img { max-width: 100%; }
pre, pre code { white-space: pre !important; word-break: normal !important; overflow-wrap: normal !important; }
"""

def main(out=ROOT / "Placeholder_Report.pdf"):
    html = subprocess.run(["pandoc", str(ROOT / "technical_report.md"), "-f", "gfm", "-t", "html5", "-s",
                           "--metadata", "pagetitle=Technical report", "--resource-path", str(ROOT)],
                          check=True, capture_output=True, text=True).stdout
    html = html.replace("</head>", f"<base href=\"{ROOT.as_uri()}/\"><style>{CSS}</style></head>")  # images resolve from the repo root
    tmp = ROOT / "docs" / "_report.html"; tmp.write_text(html)
    chrome = os.environ.get("CHROME_BIN") or shutil.which("chromium") or shutil.which("google-chrome") or "/opt/pw-browsers/chromium"
    subprocess.run([chrome, "--headless", "--no-sandbox", "--disable-gpu", "--no-pdf-header-footer",
                    f"--print-to-pdf={out}", tmp.as_uri()], check=True, capture_output=True)
    tmp.unlink()
    print(out)

if __name__ == "__main__":
    main(*[pathlib.Path(a) for a in sys.argv[1:]])
