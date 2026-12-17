'use strict'
// All room links are relative to the GitHub Pages project, including a custom domain.
const pageBase = new URL('./',location.href).href
const endpointPattern = /^https:\/\/script\.google\.com\/macros\/s\/[a-zA-Z0-9_-]{20,}\/exec$/
const chunkSize = 3 * 1024 * 1024
function publicRoom(code){return pageBase + '?room=' + code}

async function apiDrive(action,data={}) {
  if (!endpointPattern.test(window.SHARE_ENDPOINT)) throw new Error('Missing deployment')
  const response = await fetch(window.SHARE_ENDPOINT,{
    method:'POST',body:JSON.stringify({action,...data}),
    headers:{'Content-Type':'text/plain;charset=utf-8'},mode:'cors',
    redirect:'follow',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(100000)
  })
  if(!response.ok) throw Object.assign(new Error('Server error'),{status:response.status})
  const result = await response.json()
  if(result.status>=400)throw Object.assign(new Error('Room rejected'),{status:result.status})
  return result
}

// Keep the proof in this tab, never in an invitation or a public URL.
const loginSlot='mungming-share:google'
const hexBytes=bytes=>Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('')
async function challengeFor(verifier){
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))
  return hexBytes(new Uint8Array(digest))
}
async function startGoogleLogin(){
  if(!endpointPattern.test(window.SHARE_LOGIN)||window.SHARE_LOGIN===window.SHARE_ENDPOINT)
    throw new Error('Invalid Google sign-in URL')
  const verifier=hexBytes(crypto.getRandomValues(new Uint8Array(32)))
  const target=new URL(window.SHARE_LOGIN)
  target.searchParams.set('challenge',await challengeFor(verifier))
  target.searchParams.set('lang',documentLanguage())
  sessionStorage.setItem(loginSlot,JSON.stringify({verifier,started:Date.now()}))
  location.assign(target.href)
}
function documentLanguage(){
  return typeof document!=='undefined' && document.documentElement.lang==='en'?'en':'th'
}
async function finishGoogleLogin(){
  const params=new URLSearchParams(location.hash.slice(1))
  history.replaceState({},'',pageBase)
  const state=sessionStorage.getItem(loginSlot)
  sessionStorage.removeItem(loginSlot)
  const {verifier,started}=JSON.parse(state||'{}')
  const ticket=params.get('ticket'), challenge=params.get('challenge'),age=Date.now()-started
  if(!/^[a-f0-9]{64}$/.test(ticket)||!/^[a-f0-9]{64}$/.test(verifier)||
      !Number.isSafeInteger(started)||age<0||age>600000||challenge!==await challengeFor(verifier))
    throw Object.assign(new Error('Expired or invalid sign-in'),{status:403})
  const result=await apiDrive('create',{ticket,verifier})
  return {...result,url:publicRoom(result.code)}
}
async function request(path,method='GET',body,owner){
  const [,code,action,id]=path.split('/')
  if(path==='info')return {mode:'drive',drive:true,url:pageBase}
  if(method==='DELETE')return apiDrive(action==='items'?'remove':'close',{code,owner,id})
  if(action==='text')return apiDrive('text',{code,text:body.text})
  if(action==='files')return readFileFromDrive(code,id)
  const result=await apiDrive('list',{code})
  return {...result,url:publicRoom(code)}
}
function data64(blob){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result.slice(reader.result.indexOf(',')+1))
    reader.onerror=()=>reject(reader.error)
    reader.readAsDataURL(blob)
  })
}
async function transfer(action,args){
  for(let attempt=0; ;attempt++){
    try{return await apiDrive(action,args)}
    catch(err){
      if(attempt>=2||(err.status && ![429,500,502,503,504].includes(err.status)))throw err
      await new Promise(done=>setTimeout(done,1200*2**attempt))
    }
  }
}
async function upload(path,file,progress){
  if(file.size===0||file.size>52428800)throw Object.assign(new Error('size'),{status:file.size?413:400})
  const code=path.split('/')[1]
  const {uploadId}=await apiDrive('begin',{code,name:file.name,size:file.size})
  if(!uploadId)throw new Error('upload failed')
  for(let offset=0;offset<file.size;offset+=chunkSize){
    const chunk=file.slice(offset,offset+chunkSize)
    const data=await data64(chunk)
    await transfer('chunk',{code,uploadId,offset,data})
    progress.value=(offset+chunk.size)*100/file.size
  }
}
async function readFileFromDrive(code,id) {
  const file=room.items.find(it=>it.kind==='file' && it.id===id)
  if(!file||file.size>52428800||file.size<1)throw new Error('Invalid file')
  const chunks=[]
  for(let offset=0;offset<file.size;offset+=chunkSize){
    const {data}=await transfer('download',{code,id,offset})
    const raw=atob(data)
    if(raw.length!==Math.min(chunkSize,file.size-offset))throw new Error('Incomplete download')
    const buf=new Uint8Array(raw.length)
    for(let i=0;i<raw.length;i++)buf[i]=raw.charCodeAt(i)
    chunks.push(buf)
  }
  return new Blob(chunks,{type:'application/octet-stream'})
}
function localQR(code) {
  const svg=makeQrSvg(publicRoom(code))
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}
