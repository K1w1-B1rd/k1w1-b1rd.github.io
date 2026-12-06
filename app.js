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
  return `<article class="task"><div class="task-head"><span class="code">${label}</span>${interactive?`<span class="task-actions"><button class="btn" type="button" data-holst="${task.code}" title="Копировать условие как PNG">Для Holst</button>${task.group?`<button class="btn" type="button" data-holst="${task.code}" data-holst-pack="1">Блок для Holst</button>`:""}${action}${guideLinks(task.code)}</span>`:""}</div>${showShared?condition(task,!print):""}<div class="task-body">${task.html}</div></article>`;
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
  const practice=getPracticeTopic();
  if(practice){viewTopicPractice(practice);return;}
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

const practiceTopics={"t01":{"title":"Условные обозначения на плане","codes":["EABF12","AA5926","C9CC62","50AAED","9DA1CD","29F1E0"]},"t02":{"title":"Как читать таблицу","codes":["F2EFEB","F6E670","061534"]},"t03":{"title":"Масштаб и маршрут","codes":["E30C8F","5F0063","47CB29","D73DC8","279B0A","425E7D"]},"t04":{"title":"Размеры автомобильных шин","codes":["F2EFEB","F6E670","D61C70","736242","6F6F28","18BC88"]},"t05":{"title":"Площадь по плану","codes":["6453AD","2789BB","B10B55","37804F","DC13FC"]},"t06":{"title":"Форматы листов бумаги","codes":["187F35"]},"t07":{"title":"Процент изменения","codes":["AEDE0E","58B632","3C0EC5","DC13FC","001035"]},"t08":{"title":"Покупка упаковок","codes":["39BF75","47A37D","A62909","F9F909"]},"t09":{"title":"Сравнение тарифов","codes":["BBE7E8"]},"t10":{"title":"Сложение и вычитание дробей","codes":["097E41"]},"t11":{"title":"Умножение и деление дробей","codes":["711640"]},"t12":{"title":"Порядок действий и знаки","codes":["ED0542"]},"t13":{"title":"Числа на координатной прямой","codes":["453B45","F1F841","9DCF4D","9BFC49","6F944F","A796FE"]},"t14":{"title":"Сравнение корней и дробей","codes":["F2CF43","73D345","E34047","9029F5"]},"t15":{"title":"Свойства степеней","codes":["F89C42","75A243"]},"t16":{"title":"Квадратные корни","codes":["238A42","D4F24A","508746","E34047","1B7BF7","9029F5"]},"t17":{"title":"Формулы сокращённого умножения","codes":["238A42"]},"t18":{"title":"Линейное уравнение","codes":["AEA848","28287F"]},"t19":{"title":"Квадратное уравнение: дискриминант","codes":["EA4046","4318F0","4AF24D","8FB942"]},"t20":{"title":"Неполное квадратное уравнение","codes":[]},"t21":{"title":"Дробно-рациональное уравнение","codes":["7A30BC"]},"t22":{"title":"Система линейных уравнений","codes":[]},"t23":{"title":"Замена переменной","codes":[]},"t24":{"title":"Равновозможные исходы","codes":["46334D","B60144","34D340","83D04F","11C4F5","D9C5FA"]},"t25":{"title":"Противоположное событие","codes":[]},"t26":{"title":"График линейной функции","codes":["EBD148","634640","B7EAFA","152506","47E77C","CC6397"]},"t27":{"title":"Парабола и её вершина","codes":["FADB4B","0CB842","90FF4E","1B27B2"]},"t28":{"title":"График обратной пропорциональности","codes":["F2AF4A","C1EF4B","D76AF4","B33F72","5E5E79"]},"t29":{"title":"Подстановка в формулу","codes":["494C47","0A4D44","041048","CA6040","2AFEF1","44D347"]},"t30":{"title":"Как выразить переменную","codes":["494C47","CA6040","4B2C4D","8B85A3"]},"t31":{"title":"Линейные неравенства","codes":["72B7F0"]},"t32":{"title":"Квадратные неравенства","codes":["2FAC43","37EB4D","4F79F5","8C1FFA","21F913"]},"t33":{"title":"Дробные неравенства","codes":["C62D48"]},"t34":{"title":"Арифметическая прогрессия","codes":["1F7343","5F1149","656145","6EAFF6","DDFA05","DA517E"]},"t35":{"title":"Геометрическая прогрессия","codes":["A3E245"]},"t36":{"title":"Высота треугольника","codes":["4E59F7","AA90F7","C404FC","22C21A","B5384B","2E1F4A"]},"t37":{"title":"Медиана треугольника","codes":["02E441","A05CF1","CF9F09","6EFCFF"]},"t38":{"title":"Биссектриса треугольника","codes":["BD0443","39A249","52CB7E","4E334E","006642","5A2C47"]},"t39":{"title":"Углы треугольника","codes":["64AC4E","39A249","AA90F7","6EFCFF","B8232F"]},"t40":{"title":"Равнобедренный треугольник","codes":["24F14A","978344","913047","576FF5","BA927F","DBBC7F"]},"t41":{"title":"Теорема Пифагора","codes":["760E4B","760845","2BD44A","916443","D4F4F0","2E1F4A"]},"t42":{"title":"Синус, косинус и тангенс","codes":["20BC46","B972FB","C3A5F2"]},"t43":{"title":"Площадь треугольника","codes":["916443","86F9F5","22C21A"]},"t44":{"title":"Равенство: две стороны и угол между ними","codes":[]},"t45":{"title":"Равенство: сторона и два прилежащих угла","codes":[]},"t46":{"title":"Равенство: три стороны","codes":[]},"t47":{"title":"Подобие: два угла","codes":["BE9A49","B81A7C","B35E5A","2FEF51","A57F97","9B683D"]},"t48":{"title":"Подобие: две стороны и угол между ними","codes":[]},"t49":{"title":"Подобие: три стороны","codes":[]},"t50":{"title":"Подобие: площади и высоты","codes":[]},"t51":{"title":"Центральный и вписанный углы","codes":["5ED7FC","FE3D40","314B4D"]},"t52":{"title":"Касательная и радиус","codes":["EC1F63","D5F808","6D4E75","26D14E","BE20F1"]},"t53":{"title":"Длина окружности и площадь круга","codes":[]},"t54":{"title":"Вписанный четырёхугольник","codes":["BE804A","314B4D","C2DCFD"]},"t55":{"title":"Свойства параллелограмма","codes":["F77141","E13348","E63248","3F9748","439BFB","0E2BF9"]},"t56":{"title":"Прямоугольник, ромб и квадрат","codes":["45B944","426640","FA194C","094344","12BC49","24F14A"]},"t57":{"title":"Трапеция: средняя линия и площадь","codes":["146E47","5D3C40","F70300","D2652B","51A343","8D9E03"]},"t58":{"title":"Площади четырёхугольников","codes":["C6D6F9","F70300","925604","B08979","FE1E2B","D2652B"]},"t59":{"title":"Длина отрезка на клетках","codes":["C07243","FF5073","3F5819"]},"t60":{"title":"Площадь фигуры на клетках","codes":["0C5645","566A4E","383C46","704DB1","FC2F4A"]},"t61":{"title":"Истинные утверждения и контрпримеры","codes":["45B944","426640","094344","107445","114149","24F14A"]},"t62":{"title":"Движение: скорость, время, путь","codes":["40EE48","CB584C","ADA209","68C109","3FBD07","320605"]},"t63":{"title":"Совместная работа","codes":["7DCBF1","CFB70C","1D322C"]},"t64":{"title":"Смеси и концентрация","codes":["BA1943","9794BA"]},"t65":{"title":"График функции с модулем","codes":["675547","6DCB49","F98AF0","F486F7","C0BD4C","B50355"]},"t66":{"title":"График с выколотой точкой","codes":["632946"]},"t67":{"title":"Два шага: высота и площадь","codes":[]},"t68":{"title":"Как записать доказательство","codes":["4E334E","006642","BE9A49","BD4A4E","DFBC4D","613B4F"]},"t69":{"title":"Высота к гипотенузе и подобие","codes":["286410","9CB749"]}};
const practiceByCode={"EABF12":["t01"],"AA5926":["t01"],"C9CC62":["t01"],"50AAED":["t01"],"9DA1CD":["t01"],"29F1E0":["t01"],"F2EFEB":["t02","t04"],"F6E670":["t02","t04"],"061534":["t02"],"E30C8F":["t03"],"5F0063":["t03"],"47CB29":["t03"],"D73DC8":["t03"],"279B0A":["t03"],"425E7D":["t03"],"D61C70":["t04"],"736242":["t04"],"6F6F28":["t04"],"18BC88":["t04"],"6453AD":["t05"],"2789BB":["t05"],"B10B55":["t05"],"37804F":["t05"],"DC13FC":["t05","t07"],"187F35":["t06"],"AEDE0E":["t07"],"58B632":["t07"],"3C0EC5":["t07"],"001035":["t07"],"39BF75":["t08"],"47A37D":["t08"],"A62909":["t08"],"F9F909":["t08"],"BBE7E8":["t09"],"097E41":["t10"],"711640":["t11"],"ED0542":["t12"],"453B45":["t13"],"F1F841":["t13"],"9DCF4D":["t13"],"9BFC49":["t13"],"6F944F":["t13"],"A796FE":["t13"],"F2CF43":["t14"],"73D345":["t14"],"E34047":["t14","t16"],"9029F5":["t14","t16"],"F89C42":["t15"],"75A243":["t15"],"238A42":["t16","t17"],"D4F24A":["t16"],"508746":["t16"],"1B7BF7":["t16"],"AEA848":["t18"],"28287F":["t18"],"EA4046":["t19"],"4318F0":["t19"],"4AF24D":["t19"],"8FB942":["t19"],"7A30BC":["t21"],"46334D":["t24"],"B60144":["t24"],"34D340":["t24"],"83D04F":["t24"],"11C4F5":["t24"],"D9C5FA":["t24"],"EBD148":["t26"],"634640":["t26"],"B7EAFA":["t26"],"152506":["t26"],"47E77C":["t26"],"CC6397":["t26"],"FADB4B":["t27"],"0CB842":["t27"],"90FF4E":["t27"],"1B27B2":["t27"],"F2AF4A":["t28"],"C1EF4B":["t28"],"D76AF4":["t28"],"B33F72":["t28"],"5E5E79":["t28"],"494C47":["t29","t30"],"0A4D44":["t29"],"041048":["t29"],"CA6040":["t29","t30"],"2AFEF1":["t29"],"44D347":["t29"],"4B2C4D":["t30"],"8B85A3":["t30"],"72B7F0":["t31"],"2FAC43":["t32"],"37EB4D":["t32"],"4F79F5":["t32"],"8C1FFA":["t32"],"21F913":["t32"],"C62D48":["t33"],"1F7343":["t34"],"5F1149":["t34"],"656145":["t34"],"6EAFF6":["t34"],"DDFA05":["t34"],"DA517E":["t34"],"A3E245":["t35"],"4E59F7":["t36"],"AA90F7":["t36","t39"],"C404FC":["t36"],"22C21A":["t36","t43"],"B5384B":["t36"],"2E1F4A":["t36","t41"],"02E441":["t37"],"A05CF1":["t37"],"CF9F09":["t37"],"6EFCFF":["t37","t39"],"BD0443":["t38"],"39A249":["t38","t39"],"52CB7E":["t38"],"4E334E":["t38","t68"],"006642":["t38","t68"],"5A2C47":["t38"],"64AC4E":["t39"],"B8232F":["t39"],"24F14A":["t40","t56","t61"],"978344":["t40"],"913047":["t40"],"576FF5":["t40"],"BA927F":["t40"],"DBBC7F":["t40"],"760E4B":["t41"],"760845":["t41"],"2BD44A":["t41"],"916443":["t41","t43"],"D4F4F0":["t41"],"20BC46":["t42"],"B972FB":["t42"],"C3A5F2":["t42"],"86F9F5":["t43"],"BE9A49":["t47","t68"],"B81A7C":["t47"],"B35E5A":["t47"],"2FEF51":["t47"],"A57F97":["t47"],"9B683D":["t47"],"5ED7FC":["t51"],"FE3D40":["t51"],"314B4D":["t51","t54"],"EC1F63":["t52"],"D5F808":["t52"],"6D4E75":["t52"],"26D14E":["t52"],"BE20F1":["t52"],"BE804A":["t54"],"C2DCFD":["t54"],"F77141":["t55"],"E13348":["t55"],"E63248":["t55"],"3F9748":["t55"],"439BFB":["t55"],"0E2BF9":["t55"],"45B944":["t56","t61"],"426640":["t56","t61"],"FA194C":["t56"],"094344":["t56","t61"],"12BC49":["t56"],"146E47":["t57"],"5D3C40":["t57"],"F70300":["t57","t58"],"D2652B":["t57","t58"],"51A343":["t57"],"8D9E03":["t57"],"C6D6F9":["t58"],"925604":["t58"],"B08979":["t58"],"FE1E2B":["t58"],"C07243":["t59"],"FF5073":["t59"],"3F5819":["t59"],"0C5645":["t60"],"566A4E":["t60"],"383C46":["t60"],"704DB1":["t60"],"FC2F4A":["t60"],"107445":["t61"],"114149":["t61"],"40EE48":["t62"],"CB584C":["t62"],"ADA209":["t62"],"68C109":["t62"],"3FBD07":["t62"],"320605":["t62"],"7DCBF1":["t63"],"CFB70C":["t63"],"1D322C":["t63"],"BA1943":["t64"],"9794BA":["t64"],"675547":["t65"],"6DCB49":["t65"],"F98AF0":["t65"],"F486F7":["t65"],"C0BD4C":["t65"],"B50355":["t65"],"632946":["t66"],"BD4A4E":["t68"],"DFBC4D":["t68"],"613B4F":["t68"],"286410":["t69"],"9CB749":["t69"]};
document.head.insertAdjacentHTML("beforeend",'<style>.task-actions .guide-link{display:inline-flex;align-items:center;text-decoration:none}.practice-back{margin-top:12px;display:inline-block}</style>');
function getPracticeTopic(){
  const match=/^#practice-(t\d\d)$/.exec(location.hash);
  return match&&Object.hasOwn(practiceTopics,match[1])?match[1]:null;
}
function guideLinks(code){
  const ids=practiceByCode[code]||[];
  if(!ids.length)return "";
  if(ids.length===1)return `<a class="btn guide-link" href="guides.html#${ids[0]}" title="${escapeHtml(practiceTopics[ids[0]].title)}">К памятке</a>`;
  return `<details class="guide-menu"><summary class="btn">К памяткам</summary><ul>${ids.map(id=>`<li><a href="guides.html#${id}">${escapeHtml(practiceTopics[id].title)}</a></li>`).join("")}</ul></details>`;
}
async function viewTopicPractice(id){
  const current=++version;
  const topic=practiceTopics[id];
  app.innerHTML=hero(escapeHtml(topic.title),"Практика по теме · задания ФИПИ")+
    `<section class="panel"><a href="guides.html#${id}">Вернуться к памятке</a> · <a href="#bank">Открыть весь банк</a></section><div id="practice-results" aria-live="polite"><p class="muted">Загружаем задания…</p></div>`;
  const results=document.querySelector("#practice-results");
  try{
    const rows=await Promise.all(topic.codes.map(async code=>(await getSection(codes[code])).tasks.find(task=>task.code===code)));
    const tasks=await withShared(rows.filter(Boolean));
    if(current!==version)return;
    results.innerHTML=tasks.map(task=>card(task)).join("")||'<p class="empty">В этой подборке нет заданий.</p>';
    attachActions(results,(button,added)=>{
      button.textContent=added?"Убрать":"В подборку";
      button.setAttribute("aria-pressed",added);
    });
  }catch{
    if(current!==version)return;
    results.innerHTML='<div class="empty"><p>Задания не загрузились.</p><button class="btn">Повторить</button></div>';
    results.querySelector("button").onclick=()=>viewTopicPractice(id);
  }
}

render();
