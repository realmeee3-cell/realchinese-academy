/* 리얼통번역 중국어 학원 — 서비스워커 (v16.37)
   전략: 네트워크 우선(network-first)
   · 온라인일 때는 항상 새 배포본을 먼저 받아 쓴다 → 구버전 캐시 고착 없음
   · 네트워크가 없을 때만 캐시로 대신한다 (오프라인에서도 앱이 열린다) */
const VERSION = 'v16.37';
const CACHE = 'realchinese-' + VERSION;
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png'
];
const CORE_PATHS = CORE.map((p) => new URL(p, self.location.href).pathname);

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    /* 한 파일이 없어도 나머지는 담는다 (전체 실패 방지) */
    await Promise.all(CORE.map((p) => c.add(new Request(p, { cache: 'reload' })).catch(() => {})));
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k.indexOf('realchinese-') === 0 && k !== CACHE).map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;   // 번역 API·브로커 등 외부는 건드리지 않는다
  if (req.headers.get('range')) return;              // 부분 요청은 그대로 통과
  e.respondWith(networkFirst(req, url));
});

async function networkFirst(req, url) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req, { cache: 'no-store' });
    /* 앱 본문(내비게이션)과 앱 껍데기만 캐시에 남긴다 — 4MB 본문을 요청마다 다시 쓰지 않게 */
    const keep = req.mode === 'navigate' || CORE_PATHS.indexOf(url.pathname) >= 0;
    if (keep && res && res.ok && res.type === 'basic') {
      cache.put(req, res.clone()).catch(() => {});
    }
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') {
      const shell = (await cache.match('./index.html', { ignoreSearch: true })) ||
                    (await cache.match('./', { ignoreSearch: true }));
      if (shell) return shell;
    }
    return new Response(
      '<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>오프라인</title>' +
      '<body style="margin:0;height:100vh;display:grid;place-items:center;background:#1f1612;color:#f7f0e3;' +
      'font-family:-apple-system,Apple SD Gothic Neo,sans-serif;text-align:center">' +
      '<div><div style="font-size:28px;letter-spacing:.2em">리얼중국어</div>' +
      '<p style="font-size:13px;line-height:1.7;opacity:.8">지금은 오프라인이에요.<br>연결된 뒤 다시 열어 주세요.</p></div></body>',
      { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }
}
