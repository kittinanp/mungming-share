// PRIVATE, separate version in the SAME Google Apps Script project.
// Deploy this file alone with access MYSELF, never as the public room API.
const RETURN_PAGE_ = 'https://kittinanp.github.io/mungming-share/';

function doGet(e) {
  const p = (e && e.parameter) || {};
  const en = p.lang === 'en';
  const text = (th, english) => en ? english : th;
  let href = RETURN_PAGE_;
  let title = text('เริ่มที่หน้าเว็บหลัก', 'Start on the meeting page');
  let detail = text('กดสร้างห้องด้วย Google ในหน้า MUNGMING Share ก่อน', 'Choose Create with Google on MUNGMING Share first.');
  let label = text('กลับหน้าหลัก', 'Back to home');
  // Fail closed if the two deployment sources are accidentally combined.
  if (typeof doPost === 'undefined' && typeof p.challenge === 'string' &&
      /^[a-f0-9]{64}$/.test(p.challenge)) {
    const ticket = issueLogin_(p.challenge);
    href += '#ticket=' + ticket + '&amp;challenge=' + p.challenge;
    title = text('พร้อมสร้างห้องแล้ว', 'Ready to create your room');
    detail = text('ยืนยันบัญชีเจ้าของแล้ว ไฟล์ที่ส่งเข้าห้องจะบันทึกใน Google Drive ของคุณโดยอัตโนมัติ',
      'Owner confirmed. Files sent to this room will be saved in your Google Drive.');
    label = text('ยืนยันและเปิดห้อง', 'Confirm and open room');
  }
  return HtmlService.createHtmlOutput(`<!doctype html>
  <html lang="${en ? 'en' : 'th'}"><head><meta charset="utf-8">
  <style>
  *{box-sizing:border-box}body{margin:0;display:grid;place-items:center;min-height:100vh;
  padding:18px;background:radial-gradient(ellipse at 50% 25%,#241c49,#0c0d19 75%);color:#f7f6ff;
  font:16px/1.65 system-ui,sans-serif;text-align:center}
  main{width:min(100%,430px);background:#1c1d32;border:1px solid #393751;border-radius:22px;padding:30px}
  strong{color:#c2b4ff;font-weight:700}h1{font-size:1.65rem;line-height:1.4;margin:14px 0 6px}
  p{color:#c4c4dc;margin:0 auto 24px}a{display:block;color:white;text-decoration:none;font-weight:650;
  background:linear-gradient(110deg,#8764fb,#714be9);border-radius:12px;padding:13px 10px}
  a:focus-visible{outline:3px solid white;outline-offset:3px}small{display:block;margin-top:16px;color:#b0accd}
  </style></head><body><main><strong>MUNGMING Share</strong>
  <h1>${title}</h1><p>${detail}</p><a target="_top" rel="noreferrer" href="${href}">${label}</a>
  ${href === RETURN_PAGE_ ? '' : '<small>' + text('ยืนยันในแท็บนี้ภายใน 5 นาที', 'Confirm here within 5 minutes') + '</small>'}
  </main></body></html>`).setTitle('MUNGMING Share').addMetaTag('viewport','width=device-width, initial-scale=1');
}

function issueLogin_(challenge) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('ลองอีกครั้ง');
  try {
    const store = PropertiesService.getScriptProperties();
    const db = store.getProperties();
    const now = Date.now();
    const pending = [];
    Object.keys(db).filter(k => k.startsWith('LOGIN_')).forEach(k => {
      const login = JSON.parse(db[k]);
      if (login.until <= now || login.challenge === challenge) store.deleteProperty(k);
      else pending.push({ k, until: login.until });
    });
    pending.sort((a, b) => a.until - b.until);
    while (pending.length >= 20) store.deleteProperty(pending.shift().k);
    const ticket = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    const hash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, ticket)
      .map(n => ('0' + (n & 255).toString(16)).slice(-2)).join('');
    store.setProperty('LOGIN_' + hash, JSON.stringify({ challenge, until: now + 300000 }));
    return ticket;
  } finally { lock.releaseLock(); }
}
