import { generateHTML } from "@tiptap/html";
import { chromium } from "playwright-core";
import sparticuzChromium from "@sparticuz/chromium";
import { createResumeExtensions } from "@/lib/tiptap/extensions";
import type { DocumentSettings, ProseMirrorNode } from "@/types/database";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildPrintableHtml(
  title: string,
  contentJson: ProseMirrorNode,
  settings: DocumentSettings,
): string {
  const bodyHtml = generateHTML(contentJson, createResumeExtensions());
  const pageSizeCss = settings.paperSize === "a4" ? "A4" : "letter";

  const { top, right, bottom, left } = settings.margins;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page {
      size: ${pageSizeCss};
      margin: ${top}px ${right}px ${bottom}px ${left}px;
    }
    * {
      box-sizing: border-box;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: "${escapeHtml(settings.fontFamily)}", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: ${settings.baseFontSize}pt;
      line-height: ${settings.lineHeight};
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .rs-header {
      margin-bottom: 14px;
    }
    .rs-section {
      margin-bottom: 12px;
    }
    h1 {
      font-size: 20pt;
      font-weight: 700;
      margin: 0 0 4px 0;
      color: #0f172a;
    }
    h2 {
      font-size: 11pt;
      font-weight: 700;
      letter-spacing: 0.04em;
      margin: 10px 0 6px 0;
      padding-bottom: 3px;
      border-bottom: 1px solid #cbd5e1;
      color: #20334D;
      break-after: avoid;
      page-break-after: avoid;
    }
    h3 {
      font-size: 10.5pt;
      font-weight: 600;
      margin: 8px 0 3px 0;
      break-after: avoid;
    }
    p {
      margin: 0 0 4px 0;
    }
    ul, ol {
      margin: 3px 0 6px 0;
      padding-left: 18px;
    }
    li {
      margin-bottom: 2px;
    }
    hr.rs-page-break {
      border: 0;
      margin: 0;
      break-before: page;
      page-break-before: always;
    }
  </style>
</head>
<body>
  <main class="rs-document">${bodyHtml}</main>
</body>
</html>`;
}

async function resolveExecutablePath(): Promise<{
  executablePath: string;
  args: string[];
}> {
  if (process.env.CHROMIUM_EXECUTABLE_PATH) {
    return {
      executablePath: process.env.CHROMIUM_EXECUTABLE_PATH,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    };
  }

  // Serverless Linux (Vercel) uses @sparticuz/chromium
  if (process.platform === "linux") {
    const executablePath = await sparticuzChromium.executablePath();
    return {
      executablePath,
      args: sparticuzChromium.args,
    };
  }

  // Common Windows/macOS local Chrome fallback
  const localCandidates =
    process.platform === "win32"
      ? [
          "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
          "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
        ]
      : ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"];

  const fs = await import("node:fs");
  for (const candidate of localCandidates) {
    if (fs.existsSync(candidate)) {
      return {
        executablePath: candidate,
        args: ["--no-sandbox", "--disable-setuid-sandbox"],
      };
    }
  }

  throw new Error(
    "No Chromium executable found. Set CHROMIUM_EXECUTABLE_PATH in your environment.",
  );
}

export async function renderResumePdf(params: {
  title: string;
  contentJson: ProseMirrorNode;
  documentSettings: DocumentSettings;
}): Promise<Buffer> {
  const html = buildPrintableHtml(
    params.title,
    params.contentJson,
    params.documentSettings,
  );
  const { executablePath, args } = await resolveExecutablePath();

  const browser = await chromium.launch({
    executablePath,
    args,
    headless: true,
  });

  try {
    const context = await browser.newContext();
    const page = await context.newPage();

    // Security: block all external network requests during PDF rendering
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith("about:") || url.startsWith("data:")) {
        return route.continue();
      }
      return route.abort();
    });

    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);

    const pdf = await page.pdf({
      format: params.documentSettings.paperSize === "a4" ? "A4" : "Letter",
      printBackground: true,
      preferCSSPageSize: true,
    });

    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
