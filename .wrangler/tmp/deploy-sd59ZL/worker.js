var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// worker.js
var API_ORIGIN = "https://swadhyay-api.iamhappytoshare.workers.dev";
var BOT_UA_REGEX = /googlebot|google-extended|googleother|bingbot|yandex|duckduckbot|baiduspider|slurp|facebookexternalhit|twitterbot|whatsapp|telegrambot|linkedinbot|applebot|petalbot|semrushbot|ahrefsbot|mj12bot|gptbot|oai-searchbot|chatgpt-user|chatgpt|perplexitybot|perplexity-user|claudebot|claude-web|anthropic-ai|meta-externalagent|bytespider|ccbot|cohere-ai|youbot|amazonbot/i;
function isPrivateOrBlockedHost(hostname) {
  const h = String(hostname || "").trim().toLowerCase();
  if (!h) return true;
  if (h === "localhost" || h === "0.0.0.0" || h === "[::1]" || h === "::1" || h.endsWith(".local") || h.endsWith(".internal")) {
    return true;
  }
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) {
    return true;
  }
  const m172 = h.match(/^172\.(\d{1,3})\./);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) {
    return true;
  }
  return false;
}
__name(isPrivateOrBlockedHost, "isPrivateOrBlockedHost");
function tryDecodeUtf8FromLatin1(str) {
  const s = String(str || "");
  if (!s) return s;
  let hasHighByte = false;
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code > 255) return s;
    if (code >= 128) hasHighByte = true;
    bytes[i] = code;
  }
  if (!hasHighByte) return s;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return s;
  }
}
__name(tryDecodeUtf8FromLatin1, "tryDecodeUtf8FromLatin1");
function parseContentDispositionFilename(headerVal) {
  const raw = String(headerVal || "");
  if (!raw) return "";
  const utf8Match = raw.match(/filename\*\s*=\s*UTF-8''([^;\r\n]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim().replace(/^["']|["']$/g, ""));
    } catch {
      return utf8Match[1].trim();
    }
  }
  const quotedMatch = raw.match(/filename\s*=\s*"([^"\r\n]+)"/i);
  if (quotedMatch?.[1]) {
    return tryDecodeUtf8FromLatin1(quotedMatch[1].trim());
  }
  const plainMatch = raw.match(/filename\s*=\s*([^;\r\n]+)/i);
  if (plainMatch?.[1]) {
    return tryDecodeUtf8FromLatin1(plainMatch[1].trim().replace(/^["']|["']$/g, ""));
  }
  return "";
}
__name(parseContentDispositionFilename, "parseContentDispositionFilename");
function inferExtensionFromContentType(contentType = "") {
  const ct = String(contentType || "").toLowerCase();
  if (ct.includes("pdf")) return ".pdf";
  if (ct.includes("wordprocessingml")) return ".docx";
  if (ct.includes("msword")) return ".doc";
  if (ct.includes("spreadsheetml")) return ".xlsx";
  if (ct.includes("ms-excel")) return ".xls";
  if (ct.includes("text/csv")) return ".csv";
  if (ct.includes("presentationml")) return ".pptx";
  if (ct.includes("image/png")) return ".png";
  if (ct.includes("image/jpeg")) return ".jpg";
  if (ct.includes("image/webp")) return ".webp";
  return ".pdf";
}
__name(inferExtensionFromContentType, "inferExtensionFromContentType");
function sanitizeDownloadFilename(rawName, defaultExt = ".pdf") {
  const baseOnly = String(rawName || "").split("/").pop()?.split("\\").pop() || "";
  let cleaned = baseOnly.replace(/[\\/:*?"<>|\r\n]+/g, "_").trim();
  if (!cleaned) cleaned = `document${defaultExt}`;
  if (!/\.[a-z0-9]{2,5}$/i.test(cleaned)) {
    cleaned = `${cleaned}${defaultExt}`;
  }
  return cleaned;
}
__name(sanitizeDownloadFilename, "sanitizeDownloadFilename");
function encodeRfc5987(str) {
  return encodeURIComponent(str).replace(
    /['()*!]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}
__name(encodeRfc5987, "encodeRfc5987");
function buildContentDispositionAttachment(finalName) {
  const dotIdx = finalName.lastIndexOf(".");
  const ext = dotIdx > 0 ? finalName.slice(dotIdx) : "";
  const stem = dotIdx > 0 ? finalName.slice(0, dotIdx) : finalName;
  const asciiStem = stem.replace(/[^\x20-\x7E]|["\\;]/g, "_").replace(/_+/g, "_").replace(/^_+|_+$/g, "");
  const asciiName = /[a-z0-9]/i.test(asciiStem) ? `${asciiStem}${ext}` : `document${ext || ".pdf"}`;
  return `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeRfc5987(finalName)}`;
}
__name(buildContentDispositionAttachment, "buildContentDispositionAttachment");
async function handleProxyDownload(url, request) {
  const rawTarget = String(url.searchParams.get("url") || "").trim();
  const explicitName = String(url.searchParams.get("name") || "").trim();
  const fallbackName = String(url.searchParams.get("fallback") || "").trim();
  if (!rawTarget) {
    return new Response("Missing url parameter", { status: 400 });
  }
  let target;
  try {
    target = new URL(rawTarget, url.origin);
  } catch {
    return new Response("Invalid url parameter", { status: 400 });
  }
  if (target.protocol !== "https:" && target.protocol !== "http:") {
    return new Response("Unsupported protocol", { status: 400 });
  }
  if (isPrivateOrBlockedHost(target.hostname)) {
    return new Response("Blocked host", { status: 403 });
  }
  if (target.origin === url.origin && target.pathname === "/__/download") {
    return new Response("Invalid download target", { status: 400 });
  }
  const candidates = [];
  if (target.hostname.toLowerCase() === "notes.swadhyay.in") {
    const key = target.pathname.replace(/^\/+/, "");
    if (key.toLowerCase().startsWith("ncrt/")) {
      const ncrtKey = key.slice(5);
      if (ncrtKey) candidates.push(`${API_ORIGIN}/ncrt-media/${ncrtKey}`);
      candidates.push(`${API_ORIGIN}/media/${key}`);
    } else if (key) {
      candidates.push(`${API_ORIGIN}/media/${key}`);
    }
  }
  candidates.push(target.href);
  let upstream = null;
  let usedUrl = target;
  for (const candidate of candidates) {
    try {
      const resp = await fetch(candidate, {
        method: "GET",
        redirect: "follow",
        headers: {
          Accept: request.headers.get("Accept") || "*/*"
        }
      });
      if (resp.ok) {
        upstream = resp;
        usedUrl = new URL(candidate);
        break;
      }
    } catch {
    }
  }
  if (!upstream || !upstream.ok) {
    return Response.redirect(target.href, 302);
  }
  let headerOrigName = "";
  try {
    const rawHeader = upstream.headers.get("X-Original-Filename") || "";
    if (rawHeader) headerOrigName = decodeURIComponent(rawHeader.trim());
  } catch {
    headerOrigName = upstream.headers.get("X-Original-Filename") || "";
  }
  const cdFilename = parseContentDispositionFilename(upstream.headers.get("content-disposition"));
  let urlBasename;
  try {
    const rawSeg = decodeURIComponent(usedUrl.pathname.split("/").filter(Boolean).pop() || "");
    urlBasename = rawSeg.replace(/^\d{10,15}-[0-9a-f]{8}-/i, "");
  } catch {
    urlBasename = "";
  }
  const chosenRawName = headerOrigName || explicitName || cdFilename || urlBasename || fallbackName || "document.pdf";
  const contentType = upstream.headers.get("content-type") || "application/pdf";
  const urlExtMatch = usedUrl.pathname.match(/(\.[a-z0-9]{2,5})$/i);
  const defaultExt = urlExtMatch?.[1]?.toLowerCase() || inferExtensionFromContentType(contentType);
  const finalName = sanitizeDownloadFilename(chosenRawName, defaultExt);
  const headers = new Headers();
  headers.set("Content-Type", contentType);
  const contentLength = upstream.headers.get("content-length");
  if (contentLength) headers.set("Content-Length", contentLength);
  headers.set("Content-Disposition", buildContentDispositionAttachment(finalName));
  headers.set("Cache-Control", "private, no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Original-Filename", encodeRfc5987(finalName));
  return new Response(upstream.body, {
    status: 200,
    headers
  });
}
__name(handleProxyDownload, "handleProxyDownload");
function isAssetPath(pathname) {
  return pathname.startsWith("/assets/") || pathname.startsWith("/fonts/") || pathname.startsWith("/vendor/") || /\.(?:js|css|png|jpg|jpeg|gif|svg|webp|ico|woff|woff2|ttf|json|pdf|map)$/i.test(pathname);
}
__name(isAssetPath, "isAssetPath");
var worker_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    const host = url.hostname.toLowerCase();
    const pathname = url.pathname;
    if (host === "swadhyay.in" && url.protocol === "http:" || host === "www.swadhyay.in") {
      return Response.redirect(`https://swadhyay.in${pathname}${url.search}`, 301);
    }
    if (request.method === "GET" && pathname === "/__/download") {
      return handleProxyDownload(url, request);
    }
    if (request.method === "GET" && (pathname === "/sitemap.xml" || pathname === "/sitemap.xml/" || pathname === "/robots.txt" || pathname === "/llms.txt")) {
      const targetPath = pathname === "/sitemap.xml/" ? "/sitemap.xml" : pathname;
      try {
        const upstream = await fetch(`${API_ORIGIN}${targetPath}`, {
          headers: { Accept: request.headers.get("Accept") || "*/*" }
        });
        if (upstream.ok) {
          const headers = new Headers(upstream.headers);
          if (targetPath === "/sitemap.xml") {
            headers.set("Content-Type", "application/xml; charset=utf-8");
          } else {
            headers.set("Content-Type", "text/plain; charset=utf-8");
          }
          return new Response(upstream.body, {
            status: 200,
            headers
          });
        }
      } catch {
      }
      return env.ASSETS.fetch(request);
    }
    if (request.method === "GET" && !isAssetPath(pathname) && !pathname.startsWith("/admin")) {
      const ua = request.headers.get("User-Agent") || "";
      if (BOT_UA_REGEX.test(ua)) {
        const upstream = await fetch(
          `${API_ORIGIN}/api/public/seo-render?path=${encodeURIComponent(pathname)}`,
          { headers: { Accept: "text/html" } }
        );
        if (upstream.ok) {
          return new Response(upstream.body, {
            status: upstream.status,
            headers: upstream.headers
          });
        }
      }
    }
    return env.ASSETS.fetch(request);
  }
};
export {
  worker_default as default
};
//# sourceMappingURL=worker.js.map
