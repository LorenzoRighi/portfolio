const $=s=>document.querySelector(s);
let cfg,branch,photos=[];
const say=t=>{$("#msg").hidden=false;$("#msg").textContent=t};
async function api(path,opt={},raw){
  const r=await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}${path}`,{cache:"no-store",...opt,
    headers:{Authorization:"Bearer "+cfg.token,Accept:raw?"application/vnd.github.raw+json":"application/vnd.github+json"}});
  if(!r.ok)throw Error(`GitHub ha risposto ${r.status}. Controlla token, permessi e nome del repository.`);
  return r.json();
}
const post=(p,b,method="POST")=>api(p,{method,body:JSON.stringify(b)});
const read=ref=>api("/contents/photos.json?ref="+ref,{},true);
// un solo commit per operazione: immagini e photos.json restano allineati
async function commit(files,change,message){
  const head=(await api("/git/ref/heads/"+branch)).object.sha;
  const base=(await api("/git/commits/"+head)).tree.sha;
  const next=change(await read(head));
  const tree=[...files,{path:"photos.json",mode:"100644",type:"blob",content:JSON.stringify(next,null,1)}];
  const t=await post("/git/trees",{base_tree:base,tree});
  const c=await post("/git/commits",{message,tree:t.sha,parents:[head]});
  await post("/git/refs/heads/"+branch,{sha:c.sha},"PATCH");
  photos=next;list();
}
// ridimensiona e rigenera il JPEG: così spariscono anche GPS e dati EXIF
async function blob(bmp,max,path){
  const k=Math.min(1,max/Math.max(bmp.width,bmp.height));
  const c=document.createElement("canvas");c.width=Math.round(bmp.width*k);c.height=Math.round(bmp.height*k);
  c.getContext("2d").drawImage(bmp,0,0,c.width,c.height);
  const content=c.toDataURL("image/jpeg",.86).split(",")[1];
  const b=await post("/git/blobs",{content,encoding:"base64"});
  return {entry:{path,mode:"100644",type:"blob",sha:b.sha},w:c.width,h:c.height};
}
function list(){
  $("#list").replaceChildren(...photos.map(p=>{
    const d=document.createElement("div");d.className="row";
    const im=new Image();im.src=`https://raw.githubusercontent.com/${cfg.owner}/${cfg.repo}/${branch}/${p.thumb}`;im.alt="";
    const s=document.createElement("span");s.textContent=p.title||p.cat||"Senza titolo";
    const b=document.createElement("button");b.className="btn";b.textContent="Elimina";
    b.onclick=async()=>{
      if(b.textContent==="Elimina"){b.textContent="Conferma";return}
      b.disabled=true;
      try{await commit([p.src,p.thumb].map(path=>({path,mode:"100644",type:"blob",sha:null})),a=>a.filter(x=>x.src!==p.src),"Elimina foto");say("Foto eliminata.")}
      catch(e){say(e.message);b.disabled=false}};
    d.append(im,s,b);return d}));
}
async function enter(){
  try{
    const r=await api("");
    if(!r.permissions?.push)throw Error("Questo token non può modificare il repository.");
    branch=r.default_branch;photos=await read(branch);
    sessionStorage.setItem("cfg",JSON.stringify(cfg));
    $("#login").hidden=true;$("#app").hidden=false;$("#msg").hidden=true;list();
  }catch(e){say(e.message)}
}
$("#login").onsubmit=e=>{e.preventDefault();cfg={owner:$("#owner").value.trim(),repo:$("#repo").value.trim(),token:$("#token").value.trim()};$("#token").value="";enter()};
$("#out").onclick=()=>{sessionStorage.removeItem("cfg");location.reload()};
$("#up").onsubmit=async e=>{
  e.preventDefault();const btn=e.submitter;btn.disabled=true;
  try{
    const files=[],added=[];let n=0;
    for(const f of $("#files").files){
      say(`Preparo la foto ${++n} di ${$("#files").files.length}…`);
      const bmp=await createImageBitmap(f,{imageOrientation:"from-image"}),id=Date.now()+"-"+n;
      const big=await blob(bmp,2200,`photos/${id}.jpg`),small=await blob(bmp,800,`photos/${id}-s.jpg`);
      files.push(big.entry,small.entry);
      added.push({src:big.entry.path,thumb:small.entry.path,w:small.w,h:small.h,title:$("#title").value.trim(),cat:$("#cat").value.trim()});
    }
    await commit(files,a=>[...added,...a],"Aggiungi foto");
    e.target.reset();say("Foto pubblicate. Sul sito compaiono tra un paio di minuti.");
  }catch(err){say(err.message)}
  btn.disabled=false;
};
if(location.hostname.endsWith(".github.io")){
  $("#owner").value=location.hostname.split(".")[0];
  $("#repo").value=location.pathname.split("/").length>2?location.pathname.split("/")[1]:location.hostname;
}
try{cfg=JSON.parse(sessionStorage.getItem("cfg"));if(cfg)enter()}catch{}
