// MUNGMING Share · Public API version only. Do not include Owner.gs here.
// Run setup in the editor once to initialize the private Drive folder.
const FILES_ = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD_ = 'https://www.googleapis.com/upload/drive/v3/files?';
const FOLDER_TYPE_ = 'application/vnd.google-apps.folder';
const FILE_FIELDS_ = 'id,ownedByMe,shared,trashed,parents,size,md5Checksum,appProperties';
const CHUNK_ = 3 * 1024 * 1024;
const MAX_FILE_ = 50 * 1024 * 1024;
const MAX_ROOM_ = 10 * MAX_FILE_; // Account for unfinished uploads too.
const MAX_ITEMS_ = 100;
const ALPHABET_ = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function setup() {
  locked_(function () {
    const store = PropertiesService.getScriptProperties();
    let folder = store.getProperty('SHARE_FOLDER_ID');
    if (!folder) {
      const result = drive_(FILES_ + '?ignoreDefaultVisibility=true&fields=id', {
        method: 'post', contentType: 'application/json',
        payload: JSON.stringify({ name: 'MUNGMING Share', mimeType: FOLDER_TYPE_ }),
      });
      folder = json_(result).id;
    }
    checkFolder_(folder);
    store.setProperty('SHARE_FOLDER_ID', folder);
    console.log('โฟลเดอร์พร้อมใช้งาน เข้าสู่ระบบด้วยบัญชี Google ของเจ้าของเพื่อสร้างห้อง');
  });
}

function doPost(e) {
  let result;
  try {
    const post = e && e.postData;
    check_(post && typeof post.contents === 'string' && /^text\/plain(?:;|$)/i.test(post.type), 400);
    check_(post.contents.length <= 4 * 1024 * 1024 + 8192, 413);
    let req;
    try { req = JSON.parse(post.contents); } catch (_) { fail_(400); }
    check_(req && typeof req === 'object' && !Array.isArray(req), 400);
    if (req.action === 'list' || req.action === 'download') result = read_(req);
    else result = locked_(function () { return write_(req); });
  } catch (error) {
    // Never return exception text, OAuth credentials, file IDs or upload URLs.
    const status = error && error.shareStatus;
    result = { status: [400, 403, 404, 413, 429].includes(status) ? status : 500 };
  }
  return ContentService.createTextOutput(JSON.stringify(result || {})).setMimeType(ContentService.MimeType.JSON);
}

function fail_(status) { throw { shareStatus: status }; }
function check_(condition, status) { if (!condition) fail_(status); }
function locked_(callback) {
  const lock = LockService.getScriptLock();
  check_(lock.tryLock(10000), 429);
  try { return callback(); } finally { lock.releaseLock(); }
}
function secret_() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); }
function hash_(value) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value));
}
function authorized_(input, digest) {
  return typeof input === 'string' && /^[0-9a-f]{64}$/i.test(input) && hash_(input) === digest;
}
function midnight_(now) {
  const zone = 7 * 3600000;
  return (Math.floor((now + zone) / 86400000) + 1) * 86400000 - zone;
}
function byteSize_(text) { return Utilities.newBlob(text).getBytes().length; }
function save_(key, item) {
  const value = JSON.stringify(item);
  check_(byteSize_(value) <= 8800, 413);
  PropertiesService.getScriptProperties().setProperty(key, value);
}
function room_(db, code) {
  check_(typeof code === 'string' && /^[A-Z0-9]{6}$/.test(code), 400);
  const room = JSON.parse(db['R_' + code] || 'null');
  check_(room && room.expiresAt > Date.now(), 404);
  return room;
}
function itemKey_(code, id) {
  check_(typeof id === 'string' && /^[a-f0-9]{32}$/.test(id), 400);
  return 'I_' + code + '_' + id;
}
function cleanRoom_(db, code) {
  const store = PropertiesService.getScriptProperties();
  // Revoke access first, then discard only this room's index. Drive originals stay intact.
  store.deleteProperty('R_' + code);
  delete db['R_' + code];
  Object.keys(db).filter(k => k.startsWith('I_' + code + '_')).forEach(k => {
    store.deleteProperty(k);
    delete db[k];
  });
}

function hexDigest_(value) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value)
    .map(n => ('0' + (n & 255).toString(16)).slice(-2)).join('');
}

// Called under the same script lock as room creation. The private deployment
// stores only a hash of each ticket and the browser's proof challenge.
function redeemLogin_(db, req, now) {
  const valid = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
  check_(valid(req.ticket) && valid(req.verifier), 403);
  const key = 'LOGIN_' + hexDigest_(req.ticket);
  const login = JSON.parse(db[key] || 'null');
  check_(login && Number.isSafeInteger(login.until) && now < login.until &&
    login.challenge === hexDigest_(req.verifier), 403);
  PropertiesService.getScriptProperties().deleteProperty(key);
  delete db[key];
}

function create_(db, req) {
  const now = Date.now();
  redeemLogin_(db, req, now);
  Object.keys(db).filter(k => /^R_[A-Z0-9]{6}$/.test(k)).forEach(k => {
    if (JSON.parse(db[k]).expiresAt <= now) cleanRoom_(db, k.slice(2));
  });
  // Never let an interrupted cleanup revive items when an old code is reused.
  Object.keys(db).filter(k => /^I_[A-Z0-9]{6}_/.test(k) && !db['R_' + k.slice(2, 8)]).forEach(k => {
    PropertiesService.getScriptProperties().deleteProperty(k);
    delete db[k];
  });
  check_(byteSize_(JSON.stringify(db)) < 450000, 429);
  let code;
  do {
    const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, secret_());
    code = bytes.slice(0, 6).map(n => ALPHABET_[n & 31]).join('');
  } while (db['R_' + code]);
  const owner = secret_(), expiresAt = midnight_(now);
  save_('R_' + code, { ownerHash: hash_(owner), expiresAt, reserved: 0 });
  return { code, owner, expiresAt };
}

function read_(req) {
  const db = PropertiesService.getScriptProperties().getProperties();
  const code = req.code, room = room_(db, code);
  if (req.action === 'list') {
    const items = [];
    Object.keys(db).filter(k => k.startsWith('I_' + code + '_')).forEach(k => {
      const item = JSON.parse(db[k]);
      const { kind, id, createdAt, text, name, size } = item;
      if (kind === 'text') items.push({ kind, id, createdAt, text });
      if (kind === 'file') items.push({ kind, id, createdAt, name, size });
    });
    items.sort((a, b) => b.createdAt - a.createdAt);
    return { code, expiresAt: room.expiresAt, items };
  }
  const item = JSON.parse(db[itemKey_(code, req.id)] || 'null');
  check_(item && item.kind === 'file', 404);
  const offset = req.offset;
  check_(Number.isSafeInteger(offset) && offset >= 0 && offset < item.size, 400);
  const last = Math.min(item.size, offset + CHUNK_) - 1;
  const base = FILES_ + '/' + driveId_(item.driveId);
  const file = json_(drive_(base + '?fields=' + FILE_FIELDS_));
  checkFile_(file, item, db.SHARE_FOLDER_ID);
  check_(file.md5Checksum === item.md5, 404);
  const res = drive_(base + '?alt=media', { headers: { Range: 'bytes=' + offset + '-' + last } });
  if (res.getResponseCode() === 206) {
    check_(header_(res, 'content-range') === 'bytes ' + offset + '-' + last + '/' + item.size, 500);
  } else check_(res.getResponseCode() === 200 && offset === 0 && last === item.size - 1, 500);
  const bytes = res.getContent();
  check_(bytes.length === last - offset + 1 && Date.now() < room.expiresAt, 404);
  return { data: Utilities.base64Encode(bytes) };
}

function write_(req) {
  const store = PropertiesService.getScriptProperties();
  const db = store.getProperties();
  if (req.action === 'create') return create_(db, req);
  const code = req.code, room = room_(db, code);
  if (req.action === 'remove' || req.action === 'close') {
    check_(authorized_(req.owner, room.ownerHash), 403);
    if (req.action === 'close') cleanRoom_(db, code);
    else {
      const key = itemKey_(code, req.id);
      check_(db[key], 404);
      store.deleteProperty(key);
    }
    return {};
  }
  if (req.action === 'chunk') return chunk_(db, room, req);
  check_(req.action === 'text' || req.action === 'begin', 400);
  check_(Object.keys(db).filter(k => k.startsWith('I_' + code + '_')).length < MAX_ITEMS_, 429);
  check_(byteSize_(JSON.stringify(db)) < 450000, 429);
  const id = Utilities.getUuid().replace(/-/g, '');
  const key = itemKey_(code, id);
  if (req.action === 'text') {
    check_(typeof req.text === 'string' && req.text.trim(), 400);
    check_(req.text.length <= 8000 && byteSize_(JSON.stringify(req.text)) <= 8000, 413);
    save_(key, { kind: 'text', id, createdAt: Date.now(), text: req.text });
    return {};
  }
  const { name, size } = req;
  check_(Number.isSafeInteger(size) && size > 0, 400);
  check_(size <= MAX_FILE_, 413);
  check_(room.reserved + size <= MAX_ROOM_, 429);
  check_(typeof name === 'string' && name.length <= 255 && name.trim() &&
    !/^[. ]+$/.test(name) && !/[\\/\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(name), 400);
  const folder = db.SHARE_FOLDER_ID;
  checkFolder_(folder);
  const start = drive_(UPLOAD_ + 'uploadType=resumable&ignoreDefaultVisibility=true&fields=' + FILE_FIELDS_, {
    method: 'post', contentType: 'application/json; charset=UTF-8',
    headers: { 'X-Upload-Content-Length': String(size), 'X-Upload-Content-Type': 'application/octet-stream' },
    payload: JSON.stringify({ name, parents: [folder], appProperties: { shareItem: id } }),
  });
  const session = header_(start, 'location');
  checkSession_(session);
  room.reserved += size;
  save_('R_' + code, room);
  save_(key, { kind: 'pending', id, name, size, session, offset: 0 });
  return { uploadId: id };
}

function chunk_(db, room, req) {
  const key = itemKey_(req.code, req.uploadId);
  const item = JSON.parse(db[key] || 'null');
  check_(item && ['pending', 'file'].includes(item.kind), 404);
  const offset = req.offset;
  check_(Number.isSafeInteger(offset) && offset >= 0 && offset < item.size && offset % CHUNK_ === 0, 400);
  const length = Math.min(CHUNK_, item.size - offset);
  check_(typeof req.data === 'string' && req.data.length === Math.ceil(length / 3) * 4 &&
    !/[^A-Za-z0-9+/=]/.test(req.data), 400);
  // Same request retried after the client lost its acknowledgement.
  if (item.kind === 'file' || offset < item.offset) return {};
  check_(offset === item.offset, 400);
  let bytes;
  try { bytes = Utilities.base64Decode(req.data); } catch (_) { fail_(400); }
  check_(bytes.length === length, 400);
  checkSession_(item.session);
  const end = offset + length;
  if (end === item.size) checkFolder_(db.SHARE_FOLDER_ID);
  const result = UrlFetchApp.fetch(item.session, {
    method: 'put', payload: bytes, contentType: 'application/octet-stream',
    headers: { 'Content-Range': 'bytes ' + offset + '-' + (end - 1) + '/' + item.size },
    followRedirects: false, muteHttpExceptions: true, escaping: false,
  });
  const status = result.getResponseCode();
  if (status === 429) fail_(429);
  if (end < item.size) {
    check_(status === 308 && header_(result, 'range') === 'bytes=0-' + (end - 1), 500);
    item.offset = end;
    save_(key, item);
  } else {
    check_(status === 200 || status === 201, 500);
    const file = json_(result);
    checkFile_(file, item, db.SHARE_FOLDER_ID);
    check_(Date.now() < room.expiresAt, 404);
    save_(key, { kind: 'file', id: item.id, name: item.name, size: item.size, createdAt: Date.now(),
      driveId: driveId_(file.id), md5: file.md5Checksum });
  }
  return {};
}

function checkSession_(session) {
  check_(typeof session === 'string' && session.startsWith(UPLOAD_) && session.length <= 2082, 500);
}
function driveId_(id) {
  check_(typeof id === 'string' && /^[A-Za-z0-9_-]{1,256}$/.test(id), 500);
  return id;
}
function checkFolder_(folder) {
  const result = json_(drive_(FILES_ + '/' + driveId_(folder) + '?fields=mimeType,ownedByMe,shared,trashed'));
  check_(result.ownedByMe && result.shared === false && result.trashed === false &&
    result.mimeType === FOLDER_TYPE_, 403);
}
function checkFile_(file, item, folder) {
  check_(file.ownedByMe && file.shared === false && file.trashed === false && file.parents &&
    file.parents.includes(folder) && file.appProperties && file.appProperties.shareItem === item.id &&
    file.md5Checksum && Number(file.size) === item.size, 404);
}
function header_(response, name) {
  const headers = response.getHeaders();
  return headers[Object.keys(headers).find(k => k.toLowerCase() === name)];
}
function drive_(url, options) {
  options = options || {};
  options.headers = options.headers || {};
  options.headers.Authorization = 'Bearer ' + ScriptApp.getOAuthToken();
  options.followRedirects = false;
  options.muteHttpExceptions = true;
  const res = UrlFetchApp.fetch(url, options);
  const status = res.getResponseCode();
  if (status === 429 || status === 404) fail_(status);
  check_(status >= 200 && status < 300, 500);
  return res;
}
function json_(response) { return JSON.parse(response.getContentText()); }
