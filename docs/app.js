'use strict'
const $ = selector=>document.querySelector(selector)
const safe = value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
const memory = new Map()
function store(key,value){
  if(value!==undefined) memory.set(key,value)
  try {
    if(value!==undefined) sessionStorage.setItem(key,value)
    return sessionStorage.getItem(key) || memory.get(key)
  } catch {return memory.get(key)}
}
let english=store('language')==='en', info, room, owner, timer, tick, pollId=0, toastTimer, jobs=0
const t=(th,en)=>english?en:th
const app=$('#app'), dialog=$('#dialog')
const icons={
  plus:'M12 5v14M5 12h14',help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 5 2.2c-1 .8-2 1-2 2.6M12 17h.01',
  clock:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2',
  globe:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
  wifi:'M2 8q10-8 20 0M5 12q7-6 14 0m-11 4q4-4 8 0m-4 4h.01',
  hash:'M5 9h16M3 15h16M10 3 6 21M18 3l-4 18',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
  file:'M5 2h9l5 5v15H5zM14 2v6h5M9 13h6M9 17h4',
  exit:'M10 3H4v18h6m5-4 5-5-5-5M9 12h11',
  close:'M6 6l12 12M6 18 18 6',
  upload:'M6 18a5 5 0 0 1-1-9.8 7 7 0 0 1 13.5.8A4.6 4.6 0 0 1 19 18M12 21V11m-4 4 4-4 4 4',
  share:'M9 15l6-6M9 7l2-2a5 5 0 0 1 7 7l-2 2M15 17l-2 2a5 5 0 0 1-7-7l2-2',
  copy:'M9 9h12v12H9zM15 6V3H3v12h3',
  qr:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h4m-7 4h3v-4m4 4v-.1M21 14v-.1',
  paste:'M9 5H5v16h14V5h-4M9 3h6v4H9zM9 12h6M9 16h4',
  send:'M21 3 3 10l8 3 3 8 7-18ZM11 13 21 3',
  chat:'M4 4h16v13H9l-5 4zM8 9h8M8 13h5',
  tray:'M3 14 6 4h12l3 10v6H3v-6ZM3 14h6l1.5 2h3l1.5-2h6',
  trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
  download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  check:'M4 12l5 5L20 6',
  folder:'M3 5h7l2 3h9v12H3z'
}
function icon(key){return `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[key]}"/></svg>`}
function action(id,key,title){return `<button class="icon" aria-label="${title}" title="${title}" data-action="${id}">${icon(key)}</button>`}
function message(s,fail=false) {
  const el=$('#toast');clearTimeout(toastTimer)
  el.textContent=s;el.className='show'+(fail?' bad':'')
  toastTimer=setTimeout(()=>el.className='',3400)
}
function errorText(status){
  return ({
    400:t('ตรวจชื่อไฟล์ ขนาดไฟล์ หรือความยาวข้อความ','Check file name, size or message length.'),
    403:t('กรุณายืนยันด้วยบัญชี Google ของเจ้าของอีกครั้งในแท็บเดิม','Please confirm the owner’s Google account again in the same tab.'),
    404:t('ไม่พบห้องนี้ หรือห้องปิดไปแล้ว','Room not found or already closed.'),
    413:t('สูงสุด 50 MB ต่อไฟล์ หรือ 8,000 ไบต์ต่อข้อความ','Limit of 50 MB per file or 8,000 bytes per message.'),
    429:t('ถึงขีดจำกัดการใช้งาน ลองใหม่ภายหลัง','Usage limit reached. Try again later.')
  })[status] || t('เชื่อมต่อไม่สำเร็จ โปรดลองอีกครั้ง','Connection failed. Please try again.')
}
async function copy(value){
  let ok=false
  try{await navigator.clipboard.writeText(value);ok=true}catch{}
  if(!ok){
    const input=document.createElement('textarea')
    input.value=value; input.className='clip'
    ;(dialog.open?dialog:document.body).append(input)
    input.select();input.setSelectionRange(0,value.length)
    try{ok=document.execCommand('copy')}catch{}
    input.remove()
  }
  if(!ok){
    modal(t('คัดลอกด้วยตนเอง','Copy manually'),`<textarea readonly id="manual">${safe(value)}</textarea>`)
    $('#manual').select()
  }else if(dialog.open){
    const btn=$('#dialog .primary')
    if(btn)btn.textContent=t('คัดลอกแล้ว','Copied')
  }else message(t('คัดลอกแล้ว','Copied'))
}
function modal(title,html){
  dialog.innerHTML=`<div class="modalhead"><h2>${title}</h2>${action('dismiss','close',t('ปิด','Close'))}</div>${html}`
  if(!dialog.open) dialog.showModal()
}
dialog.addEventListener('click',event=>{if(event.target===dialog) {
  const r=dialog.getBoundingClientRect()
  if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close()
}})
function privacy(){
  return t('ไฟล์จะถูกเก็บใน Google Drive ของเจ้าของห้อง แม้นำออกจากรายการหรือปิดห้องแล้ว','Files remain in the host’s Google Drive after removal or room closure.')
}
function help(){
  modal(t('วิธีใช้งาน','How to share'),`<div class="guide">
    <div>${icon('plus')}<p><b>${t('สร้างห้องบนคอมพิวเตอร์','Create a room')}</b>${t('กด “สร้างห้องด้วย Google” เลือกบัญชีเจ้าของ Drive แล้วกด “ยืนยันและเปิดห้อง” จากนั้นแสดง QR ให้ผู้เข้าร่วมสแกน','Choose Create with Google, sign in as the Drive owner and confirm. Show the QR code to your guests.')}</p></div>
    <div>${icon('qr')}<p><b>${t('ใช้กล้องมือถือสแกน QR','Scan the QR code')}</b>${info.mode==='lan'?t('ต่อ Wi-Fi เดียวกัน แล้วสแกน QR หรือเปิดที่อยู่ด้านล่างและกรอกรหัสห้อง','Use the same Wi-Fi and scan the QR code or visit the address below to enter the room code.'):t('หรือเปิดเว็บนี้แล้วใส่รหัสห้อง 6 ตัว ใช้ได้ทั้ง Wi-Fi และเน็ตมือถือ','Or open this site and enter the 6-character code on Wi-Fi or mobile data.')}</p></div>
    <div>${icon('upload')}<p><b>${t('เริ่มแชร์ได้ทันที','Start sharing')}</b>${t('เลือกหลายไฟล์ได้ สูงสุดไฟล์ละ 50 MB หรือส่งข้อความและลิงก์ ทุกคนที่มีรหัสจะดูและดาวน์โหลดได้','Select several files up to 50 MB each, or send text and links. Everyone with the code can see and download them.')}</p></div>
    </div><div class="notice">${t('ห้องปิดทุกเที่ยงคืนตามเวลาไทย ','Rooms close at midnight in Bangkok. ')}${privacy()}</div>
    <button class="secondary wide" data-action="site">${icon('copy')}${safe(pageBase.replace('https://',''))}</button>`)
}
function renderHeader(){
  document.documentElement.lang=english?'en':'th'
  $('#top').innerHTML=`<div class="bar"><a class="brand" href="./"><img src="./favicon.svg" alt="">MUNGMING <span>Share</span></a>
    <nav><button class="help link" data-action="help" aria-label="${t('วิธีใช้งาน','How to use')}">${icon('help')}<span>${t('วิธีใช้งาน','How to use')}</span></button>
    <div class="lang"><button data-action="th" aria-pressed="${!english}">TH</button><button data-action="en" aria-pressed="${english}">EN</button></div></nav></div>`
  const lan=info?.mode==='lan'
  $('#foot').innerHTML=info?`<div class="bar"><div>${icon(lan?'wifi':'globe')}${lan?t('Wi-Fi เดียวกัน','Same Wi-Fi'):t('ออนไลน์ · Wi-Fi และ 4G/5G','Online · Wi-Fi and 4G/5G')}</div>
    ${lan&&info.online?`<a class="link" href="${safe(info.online)}" target="_blank" rel="noopener noreferrer">${t('เปิดเว็บออนไลน์','Open online site')}</a>`:''}
    <div>${icon('clock')}${t('ปิดห้องเวลา 00:00 น. (ไทย)','Rooms close at 00:00 (Bangkok)')}</div></div>`:''
}
function reset(){
  ++pollId; clearTimeout(timer); clearInterval(tick)
  room=null;owner=null
  if(dialog.open)dialog.close()
}
function home(error=''){
  reset()
  if(location.search||location.hash)history.replaceState({},'',pageBase)
  renderHeader()
  document.title=t('MUNGMING Share • แชร์ไฟล์ข้ามเครื่อง','MUNGMING Share • Share across devices')
  app.className='home'
  app.innerHTML=`<div class="lobby">
    <img class="art" src="./art.svg" alt="" width="600" height="256">
    <h1>${t('แชร์ไฟล์<span>ข้ามเครื่อง</span>','Share <span>across devices</span>')}</h1>
    <p class="subtitle">${t('ผู้เข้าร่วมส่งไฟล์ ลิงก์ และข้อความได้โดยไม่ต้องล็อกอิน','Guests can send files, links and text without signing in.')}</p>
    <section class="panel start">
      <button class="primary create wide" id="create">${icon('plus')}${t('สร้างห้องด้วย Google','Create with Google')}</button>
      <div class="divider">${t('หรือเข้าร่วมด้วยรหัส','or join with a code')}</div>
      <form id="join"><label class="codebox">${icon('hash')}<input aria-label="${t('รหัสห้อง','Room code')}" id="code" placeholder="${t('รหัสห้อง 6 ตัว','6-character code')}" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" required dir="ltr"></label>
        <button class="join">${t('เข้าห้อง','Join room')}</button></form>
      <div class="error" id="error" role="alert">${safe(error)}</div>
    </section>
    <div class="facts"><span>${icon('file')}${t('สูงสุด 50 MB ต่อไฟล์','50 MB per file')}</span><i></i><span>${icon('qr')}${t('สแกน QR เพื่อเข้าห้อง','Join by QR code')}</span></div>

  </div>`
  const input=$('#code')
  input.oninput=()=>{input.value=input.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6);$('#error').textContent=''}
  $('#join').onsubmit=event=>{
    event.preventDefault()
    if(input.value.length!==6){$('#error').textContent=t('กรุณากรอกรหัสห้องให้ครบ 6 ตัว','Enter all 6 characters.');input.focus();return}
    enter(input.value)
  }
  $('#create').onclick=async event=>{
    const button=event.currentTarget
    button.disabled=true
    try{await startGoogleLogin()}
    catch{$('#error').textContent=t('เปิด Google ไม่ได้ กรุณาเปิดเว็บในเบราว์เซอร์ที่อนุญาตให้เก็บข้อมูลในแท็บ','Please use a browser that allows session storage.')}
    finally{button.disabled=false}
  }
}
async function enter(code){
  const operation=++pollId
  document.querySelectorAll('.start button').forEach(btn=>btn.disabled=true)
  try{
    let created
    if(!code){
      created=await finishGoogleLogin()
      code=created.code
      store('room:'+code,created.owner)
    }
    const result=created?{...created,items:[]}:await request('rooms/'+code)
    if(operation!==pollId)return
    reset();room=result
    owner=store('room:'+code)
    history.replaceState({},'',publicRoom(code))
    drawRoom()
    poll()
  }catch(err){
    if(operation!==pollId)return
    const error=errorText(err.status)
    if($('#error')){
      $('#error').textContent=error
      document.querySelectorAll('.start button').forEach(btn=>btn.disabled=false)
      $('#code').focus()
    }else home(error)
  }
}
const roomPath=()=> 'rooms/'+room.code
const qrImg=()=>`<img class="qr" alt="${t('QR สำหรับเข้าห้อง','QR code to join')}" src="${localQR(room.code)}">`
function drawRoom(){
  renderHeader()
  document.title='MUNGMING Share • '+room.code
  app.className='room'
  app.innerHTML=`<div class="roomhead"><div class="roomtitle"><h1>${t('ห้องแชร์ไฟล์','Sharing room')}</h1>
  <span id="live"></span></div><div class="controls">
    <span class="drive-badge">${icon('folder')} Google Drive</span>
    ${owner?`<button class="secondary red" data-action="end">${icon('exit')}${t('ปิดห้อง','Close room')}</button>`:`<a class="secondary" href="./">${icon('exit')}${t('กลับหน้าหลัก','Home')}</a>`}
  </div></div>
  <div class="roomgrid">
    <aside class="panel invite">
      <div class="roomcode"><span>${t('รหัสห้อง','Room code')}</span>
        <button data-action="code" class="codeval" title="${t('คัดลอกรหัส','Copy code')}">${room.code}${icon('copy')}</button></div>
      <button class="qropen" data-action="qr" aria-label="${t('ขยาย QR','Enlarge QR')}">${qrImg()}<span>${icon('qr')}QR Code</span></button>
      <p class="scan">${t('สแกนเพื่อเข้าห้อง','Scan to join')}</p>
      <button data-action="invite" class="secondary inviteLink">${icon('share')}${t('คัดลอกลิงก์','Copy link')}</button>
      ${info.mode==='lan'?`<small class="network">${t('ใช้ Wi-Fi เดียวกัน','Same Wi-Fi only')} · ${safe(pageBase.replace('https://',''))}</small>`:''}
    </aside>
    <section class="composer">
      <div class="panel writing"><div class="heading"><h2>${icon('chat')}${t('ข้อความหรือลิงก์','Text or link')}</h2>
        <button data-action="paste" class="link">${icon('paste')}${t('วาง','Paste')}</button></div>
        <textarea id="text" maxlength="8000" aria-label="${t('ข้อความหรือลิงก์','Text or link')}" placeholder="${t('พิมพ์ข้อความ หรือวางลิงก์ที่นี่…','Type a message or paste a link…')}"></textarea>
        <div class="textbar"><span id="counter">0 / 8,000 B</span><button id="send" disabled class="primary" data-action="send">${icon('send')}${t('ส่งข้อความ','Send')}</button></div>
      </div>
      <button id="drop" class="drop" data-action="pick"><span class="cloud">${icon('upload')}</span><span><strong>${t('เลือกไฟล์','Choose files')}</strong><b class="desktop">${t(' หรือลากไฟล์มาวางที่นี่',' or drop them here')}</b><small>${t('เลือกได้หลายไฟล์ สูงสุดไฟล์ละ 50 MB','Multiple files · up to 50 MB each')}</small></span></button>
      <input type="file" id="picker" multiple hidden><div id="jobs" aria-live="polite"></div>
    </section>
  </div>
  <section class="panel history"><div class="heading"><h2>${icon('tray')}${t('รายการที่แชร์','Shared items')} <span id="count"></span></h2>
    <div id="filter"></div></div><div id="items"></div></section>
  <p class="note">${icon('lock')}${t('ทุกคนที่มีรหัสเข้าถึงรายการในห้องได้ ','Anyone with this code can access shared items. ')}${privacy()}</p>`
  {
    const area=$('#text'),drop=$('#drop'), input=$('#picker')
    area.oninput=()=>{
      const bytes=area.value?new TextEncoder().encode(JSON.stringify(area.value)).length:0
      $('#send').disabled=!area.value.trim()||bytes>8000
      $('#counter').textContent=bytes.toLocaleString('en')+' / 8,000 B'
      $('#counter').classList.toggle('error',bytes>8000)
    }
    area.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();$('#send').click()}}
    input.onchange=()=>{queueFiles([...input.files]);input.value=''}
    drop.ondragover=e=>{e.preventDefault();drop.classList.add('active')}
    drop.ondragleave=()=>drop.classList.remove('active')
    drop.ondrop=e=>{e.preventDefault();drop.classList.remove('active');queueFiles([...e.dataTransfer.files])}
    live(true)
  }
  filter='all';renderItems()
  clearInterval(tick)
  tick=setInterval(()=>{if(room && Date.now()>=room.expiresAt)home(t('ห้องหรือลิงก์หมดอายุแล้ว','Room or archive expired.'))},1000)
}

function live(ok){
  const el=$('#live');if(!el)return
  el.textContent=ok?t('เชื่อมต่อแล้ว','Connected'):t('กำลังเชื่อมต่อใหม่','Reconnecting')
  el.className=ok?'ok':'retry'
}
async function poll(){
  if(!room)return
  const n=++pollId
  clearTimeout(timer)
  if(document.hidden){timer=setTimeout(poll,60000);return}
  try{
    const next=await request(roomPath())
    if(n!==pollId)return
    live(true)
    const changed=JSON.stringify(next.items)!==JSON.stringify(room.items)
    room=next
    if(changed)renderItems()
  }catch(e){
    if(n!==pollId)return
    if(e.status===404){home(errorText(404));return}
    live(false)
  }
  if(n===pollId)timer=setTimeout(poll,document.hidden?45000:5000)
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()})
const sizeText=n=>n>=1048576?(n/1048576).toFixed(1)+' MB':n>=1024?Math.ceil(n/1024)+' KB':n+' B'
function linked(value){
  return value.split(/(https?:\/\/[^\s<>"']+)/gi).map((part,i)=>{
    if(i%2){
      try{
        const url=new URL(part)
        if(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password)
          return `<a href="${safe(url.href)}" rel="noreferrer noopener nofollow" target="_blank">${safe(part)}</a>`
      }catch{}
    }
    return safe(part)
  }).join('')
}
let filter='all'
function renderItems(){
  const items=room.items.filter(it=>filter==='all'||filter===it.kind)
  $('#count').textContent=room.items.length
  $('#filter').innerHTML=!room.items.length?'':[['all',t('ทั้งหมด','All')],['file',t('ไฟล์','Files')],['text',t('ข้อความ','Text')]].map(([name,label])=>`<button data-action="filter:${name}" aria-pressed="${filter===name}">${label}</button>`).join('')
  if(!room.items.length)filter='all'
  $('#items').innerHTML=items.map(it=>{
    const file=it.kind==='file', isUrl=!file&&/^https?:\/\/\S+$/i.test(it.text)
    const time=new Date(it.createdAt).toLocaleTimeString('en-GB',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit'})
    const backup={pending:t('กำลังสำรองไปยัง Drive','Backing up to Drive'),done:t('สำรองใน Drive แล้ว','Backed up to Drive'),error:t('รอสำรองไปยัง Drive อีกครั้ง','Retrying Drive backup')}[it.backup]
    const download=t('ดาวน์โหลด','Download')
    return `<article class="item"><div class="kind ${file?'file':isUrl?'url':''}">${icon(file?'file':isUrl?'share':'chat')}</div><div class="content">
      <div class="bodytext" dir="auto">${file?safe(it.name):linked(it.text)}</div>
      <div class="meta">${file?sizeText(it.size)+' · ':''}${time}${backup?' · '+backup:''}</div>
      </div><div class="controls">
      ${file?action('get:'+it.id,'download',download):action('copy:'+it.id,'copy',t('คัดลอก','Copy'))}
      ${owner?action('remove:'+it.id,'trash',t('นำออกจากห้อง','Remove from room')):''}
      </div></article>`
  }).join('')||`<div class="empty">${icon('tray')}${filter==='all'?t('เมื่อมีคนแชร์ รายการจะปรากฏที่นี่','Shared items will appear here.'):t('ยังไม่มีรายการ','No items yet.')}</div>`
}
async function send(){
  const area=$('#text'), value=area.value, btn=$('#send')
  if(!value.trim()||btn.disabled)return
  btn.disabled=true;area.readOnly=true
  try{
    await request(roomPath()+'/text','POST',{text:value})
    if(!area.isConnected)return
    area.value=''; filter='all';renderItems();message(t('ส่งข้อความแล้ว','Message sent'));poll()
  }catch(e){message(errorText(e.status),true)}
  finally{area.readOnly=false;area.oninput()}
}
const pending=[]
function queueFiles(files){
  for(const file of files){
    const row=document.createElement('div')
    row.className='job'
    row.innerHTML=`<span>${safe(file.name)} · ${sizeText(file.size)}</span><progress value="0" max="100"></progress><small></small>`
    $('#jobs').append(row)
    const status=row.querySelector('small')
    if(!file.size||file.size>52428800){
      status.textContent=file.size?t('ไฟล์เกิน 50 MB','Over 50 MB'):t('ส่งไฟล์เปล่าไม่ได้','Cannot upload empty files')
      const close=document.createElement('button')
      close.innerHTML=icon('close');close.setAttribute('aria-label',t('ปิด','Dismiss'));close.onclick=()=>row.remove()
      row.append(close);continue
    }
    pending.push({file,row,path:roomPath()})
  }
  drain()
}
function drain(){
  while(pending.length && jobs<1){
    const {file,row,path}=pending.shift()
    if(!row.isConnected)continue
    jobs++
    upload(path,file,row.querySelector('progress')).then(()=>{
      if(!row.isConnected)return
      row.remove();filter='all';renderItems();poll()
      message(t('บันทึกไฟล์ใน Drive แล้ว','File saved to Drive'))
    }).catch(e=>{
      if(!row.isConnected)return
      row.querySelector('small').textContent=errorText(e.status)
      const retry=document.createElement('button')
      retry.textContent=t('ลองใหม่','Retry');retry.onclick=()=>{row.remove();queueFiles([file])}
      const close=document.createElement('button')
      close.innerHTML=icon('close');close.setAttribute('aria-label',t('ปิด','Dismiss'));close.onclick=()=>row.remove()
      row.append(retry,close)
    }).finally(()=>{jobs--;drain()})
  }
}
function confirmRemoval(id){
  const remove=!!id
  const title=remove?t('นำรายการออกจากห้อง','Remove item'):t('ปิดห้องสำหรับทุกคน','Close room for everyone')
  const explain=remove?t('ผู้ร่วมประชุมจะไม่เห็นรายการนี้อีก','Guests will lose access to this item.'):t('ทุกคนจะออกจากห้อง รหัสและ QR เดิมจะใช้ไม่ได้อีก','The code and QR will stop working for all guests.')
  modal(title,`<p>${explain}</p><p class="notice">${privacy()}</p>
    <div class="controls confirm"><button class="secondary" data-action="dismiss">${t('ยกเลิก','Cancel')}</button><button class="danger" id="confirm">${remove?t('นำออก','Remove'):t('ปิดห้อง','Close room')}</button></div>`)
  $('#confirm').onclick=async e=>{
    e.currentTarget.disabled=true
    try{
      await request(roomPath()+(remove?'/items/'+id:''),'DELETE',null,owner)
      dialog.close()
      if(remove)poll()
      else{store('room:'+room.code,'');home();message(t('ปิดห้องแล้ว','Room closed'))}
    }catch(err){dialog.close();message(errorText(err.status),true)}
  }
}
document.addEventListener('click',async e=>{
  const button=e.target.closest('[data-action]')
  if(!button||button.disabled)return
  const [name,id]=button.dataset.action.split(':')
  const item=room?.items.find(x=>x.id===id)
  try{
    switch(name){
      case 'th':case 'en':{
        if(!endpointPattern.test(window.SHARE_ENDPOINT))return
        if((name==='en')===english)return
        if(jobs||pending.length){message(t('รอให้ส่งไฟล์เสร็จก่อน','Please wait for uploads.'));return}
        const value=$('#text')?.value,code=$('#code')?.value
        english=name==='en';store('language',name)
        if(room){drawRoom();if(value){$('#text').value=value;$('#text').oninput()}}
        else{home();if(code)$('#code').value=code}
        break
      }
      case 'site':await copy(info.url);break
      case 'help':help();break
      case 'dismiss':dialog.close();break
      case 'send':await send();break
      case 'pick':$('#picker').click();break
      case 'paste':{
        const area=$('#text');area.focus()
        try{
          const value=await navigator.clipboard.readText()
          if(area.value.length+value.length-(area.selectionEnd-area.selectionStart)>8000){message(errorText(413),true);break}
          area.setRangeText(value,area.selectionStart,area.selectionEnd,'end');area.oninput()
        }catch{message(t('กดค้างในช่องแล้วเลือกวาง หรือกด ⌘V / Ctrl+V','Long press to paste or use ⌘V / Ctrl+V'))}
        break
      }
      case 'code':await copy(room.code);break
      case 'invite':await copy(room.url);break
      case 'copy':await copy(item.text);break
      case 'remove':confirmRemoval(id);break
      case 'end':confirmRemoval();break
      case 'filter':filter=id;renderItems();break
      case 'qr':modal(t('สแกนเพื่อเข้าห้อง','Scan to join'),`<div class="bigqr">${qrImg()}<b>${room.code}</b><span>${safe(pageBase.replace('https://',''))}</span></div><button class="primary wide" data-action="invite">${icon('share')}${t('คัดลอกลิงก์ห้อง','Copy room link')}</button>`);break
      case 'get':{
        button.disabled=true
        button.classList.add('downloading')
        try{
          message(t('กำลังดาวน์โหลดจาก Drive…','Downloading from Drive…'))
          const data=await request(roomPath()+'/files/'+id,'GET',null,owner,true)
          const a=document.createElement('a')
          a.href=URL.createObjectURL(data);a.download=item.name
          document.body.append(a);a.click();a.remove()
          setTimeout(()=>URL.revokeObjectURL(a.href),60000)
        }finally{button.disabled=false;button.classList.remove('downloading')}
        break
      }
    }
  }catch(err){message(errorText(err.status),true)}
})
addEventListener('beforeunload',event=>{if(jobs){event.preventDefault();event.returnValue=''}})
async function init(){
  try{info=await request('info')}
  catch {
    app.innerHTML=`<section class="panel start"><h2>MUNGMING Share</h2><p>${errorText()}</p><button id="retry" class="primary wide">${t('ลองอีกครั้ง','Retry')}</button></section>`
    $('#retry').onclick=()=>location.reload();return
  }
  const code=new URL(location.href).searchParams.get('room')?.toUpperCase()
  if(!endpointPattern.test(window.SHARE_ENDPOINT)){
    renderHeader()
    app.className='home'
    app.innerHTML=`<section class="panel start"><h2>${icon('folder')} MUNGMING Share</h2><p>รอเจ้าของเว็บเชื่อม Google Drive</p><p class="notice">ยังสร้างห้องหรือส่งไฟล์ไม่ได้ กรุณาตั้งค่า URL ของ Google Apps Script ใน config.js ให้เรียบร้อยก่อนเปิดใช้งาน</p></section>`
    return
  }
  if(location.hash.startsWith('#ticket='))await enter()
  else if(code&&/^[A-Z0-9]{6}$/.test(code))await enter(code)
  else home()
}
init()
