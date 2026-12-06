"use strict";
const {sections,codes}=window.catalog;
const total=Object.keys(codes).length;
const app=document.querySelector("#app");
const status=document.querySelector("#status");
const navCount=document.querySelector("#nav-count");
const perPage=12;
const memory=new Map();
let selected;
try { selected=new Set(JSON.parse(localStorage.getItem("prosto-oge-selection")||"[]").filter(code=>Object.hasOwn(codes,code))); }
catch { selected=new Set(); }
const state={section:6,page:1,query:"",topic:""};
let version=0;
let messageTimer;
let catalogPromise;
const escapeHtml=value=>String(value).replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
const sectionLabel=n=>n===0?"1–5":String(n);
const normalize=text=>text.toLowerCase().replaceAll("ё","е").trim();
const getView=()=>["collection","variants","homework"].includes(location.hash.slice(1))?location.hash.slice(1):"bank";
function announce(message){
  clearTimeout(messageTimer);
  status.textContent=message;
  status.classList.add("visible");
  messageTimer=setTimeout(()=>status.classList.remove("visible"),2300);
}
function getSection(n){
  if(!memory.has(n)){
    memory.set(n,fetch(`bank-${n}.json`).then(response=>{
      if(!response.ok) throw new Error(response.status);
      return response.json();
    }).catch(error=>{memory.delete(n);throw error;}));
  }
  return memory.get(n);
}
function getAll(){
  catalogPromise??=Promise.all(sections.map(section=>getSection(section.n))).then(data=>data.flatMap(item=>item.tasks))
    .catch(error=>{catalogPromise=null;throw error;});
  return catalogPromise;
}
function hero(title,description){
  return `<header class="hero"><h1>${title}</h1><p>${description}</p></header>`;
}
function saveSelection(){
  navCount.textContent=selected.size;
  try {localStorage.setItem("prosto-oge-selection",JSON.stringify([...selected]));} catch {}
}
function condition(task,details=false){
  if(!task.group) return "";
  const content=`<div class="task-body">${task.shared}</div>`;
  return details?`<details class="condition" open><summary>Общее условие</summary>${content}</details>`:`<div class="condition">${content}</div>`;
}
function card(task,{print=false,showShared=true,index=0,interactive=!print}={}){
  const token=task.seq===null?`№ ${sectionLabel(task.n)}`:`Вопрос ${task.seq}`;
  const label=print?`Задание ${index} · ${token} · ${task.code}`:`${token} · ФИПИ ${task.code}`;
  const action=print?"":`<button class="btn" type="button" data-code="${task.code}" aria-pressed="${selected.has(task.code)}">${selected.has(task.code)?"Убрать":"В подборку"}</button>`;
  return `<article class="task"><div class="task-head"><span class="code">${label}</span>${interactive?`<span class="task-actions"><button class="btn" type="button" data-holst="${task.code}" title="Копировать условие как PNG">Для Holst</button>${task.group?`<button class="btn" type="button" data-holst="${task.code}" data-holst-pack="1">Блок для Holst</button>`:""}${action}</span>`:""}</div>${showShared?condition(task,!print):""}<div class="task-body">${task.html}</div></article>`;
}
async function withShared(tasks){
  return Promise.all(tasks.map(async task=>task.group?{...task,shared:(await getSection(0)).shared[task.group]}:task));
}
function attachActions(container,onChange){
  container.querySelectorAll("button[data-code]").forEach(button=>button.addEventListener("click",()=>{
    const code=button.dataset.code;
    const wasSelected=selected.delete(code);
    if(!wasSelected)selected.add(code);
    saveSelection();
    announce(wasSelected?"Задание убрано":"Задание добавлено");
    onChange(button,!wasSelected);
  }));
}
function viewBank(){
  app.innerHTML=hero("Банк заданий ОГЭ",`${total.toLocaleString("ru-RU")} задания из открытого банка ФИПИ`)+
    `<section class="panel"><h2>Номер задания</h2><div class="numbers" id="numbers">${sections.map(item=>`<button type="button" data-section="${item.n}" title="${escapeHtml(item.title)}" aria-pressed="${state.section===item.n}">${sectionLabel(item.n)}</button>`).join("")}</div>
    <div class="filters"><label>Поиск по коду или условию<input id="query" type="search" placeholder="Например, 45B944" value="${escapeHtml(state.query)}"></label><label>Тема<select id="topic"><option value="">Все темы</option></select></label></div></section><div id="results"></div>`;
  const query=document.querySelector("#query");
  const topic=document.querySelector("#topic");
  query.addEventListener("input",()=>{state.query=query.value;state.page=1;state.topic="";fillResults();});
  topic.addEventListener("change",()=>{state.topic=topic.value;state.page=1;fillResults();});
  document.querySelectorAll("[data-section]").forEach(button=>button.addEventListener("click",()=>{
    state.section=Number(button.dataset.section);state.query="";state.topic="";state.page=1;
    query.value="";
    document.querySelectorAll("[data-section]").forEach(item=>item.setAttribute("aria-pressed",item===button));
    fillResults();
  }));
  fillResults();
}
async function fillResults(){
  const current=++version;
  const results=document.querySelector("#results");
  const topic=document.querySelector("#topic");
  const query=normalize(state.query);
  const section=sections.find(item=>item.n===state.section);
  results.innerHTML='<p class="muted" role="status">Загружаем задания…</p>';
  try {
    let source;
    if(query&&Object.hasOwn(codes,query.toUpperCase())){
      const code=query.toUpperCase();
      source=(await getSection(codes[code])).tasks.filter(task=>task.code===code);
    }else if(query){
      source=(await getAll()).filter(task=>normalize(task.code).includes(query)||normalize(task.text).includes(query)||task.topics.some(value=>normalize(value).includes(query)));
    }else source=(await getSection(section.n)).tasks;
    if(current!==version)return;
    const topics=[...new Set(source.flatMap(task=>task.topics))].sort((a,b)=>a.localeCompare(b,"ru",{numeric:true}));
    topic.replaceChildren(new Option("Все темы",""),...topics.map(value=>new Option(value,value)));
    topic.value=state.topic;
    const records=state.topic?source.filter(task=>task.topics.includes(state.topic)):source;
    const pages=Math.max(1,Math.ceil(records.length/perPage));
    state.page=Math.min(pages,state.page);
    const tasks=await withShared(records.slice((state.page-1)*perPage,state.page*perPage));
    if(current!==version)return;
    const title=query?"Результаты поиска":`№ ${sectionLabel(section.n)} · ${section.title}`;
    results.innerHTML=`<div class="toolbar"><h2>${title}</h2><span class="muted">Найдено: ${records.length}</span></div>`+
      (tasks.length?tasks.map((task,index)=>card(task,{showShared:!task.group||index===0||tasks[index-1].group!==task.group})).join(""):'<div class="empty">По этому запросу задач нет.</div>')+
      (pages>1?`<div class="pages"><button class="btn" data-step="-1" ${state.page===1?"disabled":""}>Назад</button><span>${state.page} / ${pages}</span><button class="btn" data-step="1" ${state.page===pages?"disabled":""}>Дальше</button></div>`:"");
    attachActions(results,(button,added)=>{button.textContent=added?"Убрать":"В подборку";button.setAttribute("aria-pressed",added);});
    results.querySelectorAll("[data-step]").forEach(button=>button.addEventListener("click",()=>{state.page+=Number(button.dataset.step);fillResults();results.scrollIntoView({block:"start"});}));
  }catch{
    if(current!==version)return;
    results.innerHTML='<div class="empty"><p>Задания не загрузились.</p><button class="btn">Повторить</button></div>';
    results.querySelector("button").onclick=fillResults;
  }
}
function arrange(tasks){
  const pages=Array.from(new Set(tasks.filter(t=>t.group).map(t=>t.group)));
  return [...pages.flatMap(group=>tasks.filter(t=>t.group===group).sort((a,b)=>a.seq-b.seq)),...tasks.filter(t=>!t.group)];
}
async function viewCollection(){
  const current=++version;
  app.innerHTML=hero("Моя подборка","Задания для урока или домашней работы");
  if(!selected.size){app.insertAdjacentHTML("beforeend",'<div class="empty"><p>Подборка пока пуста.</p><a href="#bank">Открыть банк заданий</a></div>');return;}
  app.insertAdjacentHTML("beforeend",'<div id="saved"><p class="muted">Загружаем подборку…</p></div>');
  const container=document.querySelector("#saved");
  try{
    const list=await Promise.all([...selected].map(async code=>(await getSection(codes[code])).tasks.find(task=>task.code===code)));
    const tasks=arrange(await withShared(list.filter(Boolean)));
    if(current!==version)return;
    container.innerHTML=`<div class="toolbar"><h2>Заданий: ${tasks.length}</h2><button class="btn primary" id="print">Сохранить PDF</button></div>`+
      tasks.map((task,index)=>card(task,{showShared:!task.group||index===0||tasks[index-1].group!==task.group})).join("");
    attachActions(container,viewCollection);
    document.querySelector("#print").addEventListener("click",async()=>{
      const work=document.querySelector("#print-work");
      work.innerHTML='<h1 class="print-title">Подборка заданий ОГЭ</h1><p class="print-author">Виктория Лемнару · t.me/prostomatematikka</p>'+
        tasks.map((task,index)=>card(task,{print:true,index:index+1,showShared:!task.group||index===0||tasks[index-1].group!==task.group})).join("");
      await Promise.all([...work.querySelectorAll("img")].map(image=>image.decode().catch(()=>{})));
      window.print();
    });
  }catch{
    if(current!==version)return;
    container.innerHTML='<div class="empty"><p>Подборка не загрузилась.</p><button class="btn">Повторить</button></div>';
    container.querySelector("button").onclick=viewCollection;
  }
}
function viewVariants(){
  app.innerHTML=hero("Пробники ОГЭ","20 вариантов · по 25 заданий в каждом")+
    `<div class="variants">${Array.from({length:20},(_,i)=>String(i+1).padStart(2,"0")).map(n=>
      `<article class="variant"><h2>Вариант ${n}</h2><p class="muted">235 минут · без ответов</p><a class="btn" href="OGE_variant_${n}.pdf" download aria-label="Скачать вариант ${n} в PDF">Скачать PDF</a></article>`).join("")}</div>`;
}
function render(){
  version++;
  saveSelection();
  const view=getView();
  document.querySelectorAll("[data-view]").forEach(link=>{
    if(link.dataset.view===view)link.setAttribute("aria-current","page");
    else link.removeAttribute("aria-current");
  });
  if(view==="collection")viewCollection();
  else if(view==="variants")viewVariants();
  else if(view==="homework")viewHomework();
  else viewBank();
}
window.addEventListener("hashchange",()=>{render();window.scrollTo(0,0);});

const homeworkState={number:6,level:"basic",pack:0};
const homeworkLevels={basic:"Базовый",standard:"Средний",advanced:"Продвинутый"};
let homeworkIndex;
function getHomeworkIndex(){
  homeworkIndex??=fetch("homework-index.json").then(response=>{
    if(!response.ok)throw new Error(response.status);
    return response.json();
  }).catch(error=>{homeworkIndex=null;throw error;});
  return homeworkIndex;
}
function viewHomework(){
  app.innerHTML=hero("Домашние задания","Готовые работы по каждому номеру ОГЭ без ответов")+
    `<section class="panel homework-panel">
      <div class="filters">
        <label>Номер<select id="hw-number">${sections.map(item=>`<option value="${item.n}" ${homeworkState.number===item.n?"selected":""}>№ ${sectionLabel(item.n)} · ${item.title}</option>`).join("")}</select></label>
        <label>Уровень<select id="hw-level">${Object.entries(homeworkLevels).map(([key,title])=>`<option value="${key}" ${homeworkState.level===key?"selected":""}>${title}</option>`).join("")}</select></label>
      </div>
      <p class="muted homework-note">Уровень указан относительно выбранного номера по предполагаемому числу шагов и сложности условия.</p>
    </section><div id="homework-results"></div>`;
  document.querySelector("#hw-number").onchange=event=>{
    homeworkState.number=Number(event.target.value);homeworkState.pack=0;fillHomework();
  };
  document.querySelector("#hw-level").onchange=event=>{
    homeworkState.level=event.target.value;homeworkState.pack=0;fillHomework();
  };
  fillHomework();
}
async function fillHomework(){
  const current=++version;
  const results=document.querySelector("#homework-results");
  const {number,level}=homeworkState;
  const section=sections.find(item=>item.n===number);
  results.innerHTML='<p class="muted" role="status">Загружаем домашние задания…</p>';
  try{
    const [index,data]=await Promise.all([getHomeworkIndex(),getSection(number)]);
    if(current!==version)return;
    const packs=index[number][level];
    const pack=Math.min(homeworkState.pack,packs.length-1);
    const byId=new Map(data.tasks.map(task=>[task.code,task]));
    const tasks=await withShared(packs[pack].map(code=>byId.get(code)));
    if(current!==version)return;
    const title=`№ ${sectionLabel(number)} · ${section.title}`;
    const detail=`${homeworkLevels[level]} уровень · Работа ${pack+1} из ${packs.length} · Заданий: ${tasks.length}`;
    const printTasks=()=>tasks.map((task,i)=>card(task,{
      print:true,index:i+1,showShared:!task.group||i===0||tasks[i-1].group!==task.group
    })).join("");
    results.innerHTML=`<section class="panel homework-header"><div class="toolbar"><div><h2>${title}</h2><p class="muted">${detail}</p></div>
      <button class="btn primary" id="hw-print">Сохранить PDF</button></div>
      <label class="hw-choose">Работа <select id="hw-pack">${packs.map((item,i)=>`<option value="${i}" ${i===pack?"selected":""}>№ ${i+1} · Заданий: ${item.length}</option>`).join("")}</select></label></section>`+printTasks();
    document.querySelector("#hw-pack").onchange=event=>{homeworkState.pack=Number(event.target.value);fillHomework();};
    document.querySelector("#hw-print").onclick=async()=>{
      const work=document.querySelector("#print-work");
      work.innerHTML=`<h1 class="print-title">Домашняя работа по математике</h1><h2>${title}</h2><p>${detail}</p><p class="print-author">Виктория Лемнару · t.me/prostomatematikka</p>`+printTasks();
      await Promise.all([...work.querySelectorAll("img")].map(image=>image.decode().catch(()=>{})));
      window.print();
    };
  }catch{
    if(current!==version)return;
    results.innerHTML='<div class="empty"><p>Домашние задания не загрузились.</p><button class="btn">Повторить</button></div>';
    results.querySelector("button").onclick=fillHomework;
  }
}

const holstStyle=`
  .holst-image{width:850px;padding:26px 32px;background:#fff;color:#161d2d;
    font:19px/1.45 Georgia,serif;box-sizing:border-box;overflow-wrap:break-word}
  .holst-image *{box-sizing:border-box}
  .holst-image header{font:700 15px/1.4 Arial,sans-serif;color:#443584;
    padding-bottom:12px;border-bottom:1px solid #dcd4ed;margin-bottom:12px}
  .holst-image h2{font:700 16px/1.4 Arial,sans-serif;margin:12px 0 6px}
  .holst-image p{margin:5px 0}.holst-image img{max-width:100%;height:auto;vertical-align:middle}
  .holst-image table{max-width:100%;border-spacing:0}
  .holst-image table[align=right]{float:right;margin:4px 0 8px 12px}
  .holst-image table[border="1"]{border-collapse:collapse}
  .holst-image table[border="1"] td,.holst-image table[border="1"] th{border:1px solid #838b9c;padding:4px 6px}
  .holst-image section{display:flow-root}
  .holst-image .hint{font-weight:bold}
  .holst-image .submit-outblock td.varinats-block>a+br,.holst-image .submit-outblock td.varinats-block>br:last-child{display:none}
  .holst-image .holst-shared{background:#f6f3fb;padding:8px 13px;border-radius:8px;margin-bottom:15px}
`;
const holstCss=document.createElement("style");
holstCss.textContent=holstStyle+
  ".task-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px}"+
  ".holst-stage{position:fixed;left:-10000px;top:0;pointer-events:none}";
document.head.append(holstCss);

async function holstPng(task,pack){
  const stage=document.createElement("div");
  stage.className="holst-stage";
  stage.setAttribute("aria-hidden","true");
  const content=document.createElement("div");
  content.className="holst-image";
  const label=pack?"ОГЭ № 1–5 · Практический блок":task.group?`ОГЭ № 1–5 · Вопрос ${task.seq}`:`ОГЭ № ${task.n}`;
  content.innerHTML=`<header>${label} · ФИПИ ${task.code}</header>`+
    (task.shared?`<section class="holst-shared"><h2>Общее условие</h2>${task.shared}</section>`:"")+
    (pack||[task]).map(item=>`<section>${pack?`<h2>Вопрос ${item.seq} · ФИПИ ${item.code}</h2>`:""}${item.html}</section>`).join("");
  stage.append(content);
  document.body.append(stage);
  try{
    await Promise.all([...content.querySelectorAll("img")].map(image=>image.decode()));
    await document.fonts.ready;
    const width=Math.ceil(content.getBoundingClientRect().width);
    const height=Math.ceil(content.getBoundingClientRect().height);
    const embeddedStyle=document.createElement("style");
    embeddedStyle.textContent=holstStyle;
    content.prepend(embeddedStyle);
    const xml=new XMLSerializer().serializeToString(content);
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%">${xml}</foreignObject></svg>`;
    const rendered=new Image();
    rendered.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
    await rendered.decode();
    const scale=Math.min(2,8192/Math.max(width,height));
    const canvas=document.createElement("canvas");
    canvas.width=Math.ceil(width*scale);
    canvas.height=Math.ceil(height*scale);
    const ctx=canvas.getContext("2d");
    ctx.fillStyle="#fff";
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(rendered,0,0,canvas.width,canvas.height);
    return await new Promise((resolve,reject)=>canvas.toBlob(blob=>{
      if(blob)resolve(blob);else reject(new Error("PNG export failed"));
    },"image/png"));
  }finally{
    stage.remove();
  }
}
function downloadHolst(blob,code){
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url;
  a.download=`FIPI-${code}.png`;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),15000);
}
app.addEventListener("click",async event=>{
  const button=event.target.closest("[data-holst]");
  if(!button)return;
  const code=button.dataset.holst;
  button.disabled=true;
  const png=(async()=>{
    const section=await getSection(codes[code]);
    const task=section.tasks.find(item=>item.code===code);
    let pack;
    if(button.dataset.holstPack){
      const index=await getHomeworkIndex();
      const ids=Object.values(index[0]).flat().find(group=>group.includes(code));
      if(!ids)throw new Error("Missing practice block");
      const byId=new Map(section.tasks.map(item=>[item.code,item]));
      pack=ids.map(id=>byId.get(id));
    }
    return holstPng({...task,shared:section.shared[task.group]},pack);
  })();
  try{
    if(navigator.clipboard?.write&&typeof ClipboardItem==="function"){
      try{
        await navigator.clipboard.write([new ClipboardItem({"image/png":png})]);
        announce("Картинка скопирована. Вставь в Holst через Ctrl + V.");
        return;
      }catch{}
    }
    downloadHolst(await png,code);
    announce("PNG скачан. Перетащи его на доску Holst.");
  }catch{
    announce("Не удалось сделать картинку. Попробуй ещё раз.");
  }finally{button.disabled=false;}
});

render();
