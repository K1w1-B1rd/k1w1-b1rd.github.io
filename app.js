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
const getView=()=>location.hash.startsWith("#report=")?"report":["collection","variants","homework","tests"].includes(location.hash.slice(1))?location.hash.slice(1):"bank";
function announce(message){
  clearTimeout(messageTimer);
  status.textContent=message;
  status.classList.add("visible");
  messageTimer=setTimeout(()=>status.classList.remove("visible"),2300);
}
function getSection(n){
  if(!memory.has(n)){
    memory.set(n,fetch(`bank-${n}.json${n===6||n===7?"?v=fractions-1":""}`).then(response=>{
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
  return `<article class="task"><div class="task-head"><span class="code">${label}</span>${interactive?`<span class="task-actions"><button class="btn" type="button" data-holst="${task.code}" title="Копировать условие как PNG">Для Holst</button>${task.group?`<button class="btn" type="button" data-holst="${task.code}" data-holst-pack="1">Блок для Holst</button>`:""}${action}${guideLinks(task.code)}</span>`:""}</div>${showShared?condition(task,!print):""}<div class="task-body">${task.html}</div>${interactive?answerDetails(task.code):""}</article>`;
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
  else if(view==="tests")viewTests();
  else if(view==="report")viewTestReport();
  else viewBank();
}
window.addEventListener("hashchange",()=>{render();window.scrollTo(0,0);});

const homeworkState={number:6,level:"basic",pack:0};
const homeworkLevels={basic:"Базовый",standard:"Средний",advanced:"Продвинутый"};
let homeworkIndex;
function getHomeworkIndex(){
  homeworkIndex??=fetch("homework-index.json?v=fractions-1").then(response=>{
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

const verifiedAnswers={"494C47":"5","46334D":"0,5","4F5745":"116","F42F42":"15","F89C42":"32","FD6745":"0,85","F36046":"20","0A4D44":"88000","097E41":"-0,62","041048":"50500","71C14F":"64","711640":"1,8","760E4B":"17","760845":"9","70D149":"0,8","75A243":"25","B60144":"0,1","B7F941":"6","BB7A45":"30","B0674A":"0,4","B0D648":"-12","1F7343":"46","2FB845":"14","217049":"6","21014E":"14,3","2BD043":"0,88","D32446":"81","54924B":"1,26","5F1149":"47","510C4E":"-49","508746":"64","ACC044":"10","A61940":"108","AA2745":"0,8","A9E845":"10","A3E245":"351","AF1E46":"0,1","AEA848":"9,7","CA6040":"3","CA994A":"0","CB584C":"10","C0AE4C":"0,98","C67C4E":"0,65","9B8840":"14","9D094B":"6","916443":"18","ED0F47":"5","EDD84B":"-65","ED0542":"78","EA4046":"3","69EC44":"-3","65D842":"0,9","656145":"341","690249":"0,25","36F14B":"0,8","30344D":"1","310245":"10","3CC449":"-2,3","8EE344":"11","807E4F":"32","83D04F":"0,1","8B0E46":"3","8EC646":"486","4318F0":"9","492BF7":"0,3","4DC1F1":"0,1","4609FA":"6","4816FE":"8","4E80F6":"0,3","F484F4":"27","FFCFFF":"0,95","FC81F0":"0,86","09ACF2":"0,9","038EFE":"125","02AAF8":"10","B213FA":"32","176BF4":"2","1B7BF7":"8","11E6F2":"66","11C4F5":"0,1","155EF3":"14","28DDF4":"352","28EEF7":"15","27B2F1":"0","286CF5":"0","2EDEFA":"16","D39BF5":"17,5","D8EAFA":"36","5ED7FC":"33","5256FC":"100","5BD5F6":"0,125","A830FB":"11","AFA7F5":"15","C2DCFD":"102","C6D6F9":"98","CD69F9":"0,4","9937FD":"0","EA23F7":"9","EE6BFB":"50","EF17F5":"42","EC48FA":"49","E4CBFC":"16","ED8DF8":"1,55","6925F1":"680","63D1F1":"27","6AB9FA":"12","6EAFF6":"41","3798FF":"36","3A65F7":"12","3BAEFA":"1,6","39B2FC":"132","33FBF3":"2,1","86FCF3":"30600","81F1F8":"27","4CAF07":"40,5","4C0E02":"4","436D02":"16","F70300":"78","F6B402":"20","F2E006":"2430","03A10C":"36","72120D":"90","B3790C":"36","BD7B08":"0","12D604":"48","1AA200":"15","1FCC0B":"64","1D5205":"252","214904":"38,27","2AA50B":"22","23D305":"22400","D29804":"27","DFF702":"2","DDFA05":"43","D90D09":"25","DA6303":"4","5E7907":"63","5EC609":"8","53AD0E":"16","AD5102":"0,8","A7BC0A":"17","A45F0C":"4","91AB0C":"8","E85401":"4","E51F08":"11","60570D":"5","6FB00A":"6","682F09":"325","68C109":"19","6FD203":"0,72","3D880F":"75","314D07":"6,8","3F6407":"2","83E80F":"21","83F40D":"2","82720D":"5","444775":"55","455679":"840","408A76":"12,1","40C973":"0,92","4A8273":"9","F36B72":"0,79","F08F7C":"13","09EE70":"9","09BC71":"8","752E75":"143","7D3079":"13,7","7F0B7E":"8","BF1670":"-121","B8CB79":"9","19C376":"32","28287F":"-0,7","29D579":"0,1","D1557F":"9","DC157C":"0,87","DA517E":"50","533D74":"125","58667F":"134","5DF571":"10","54927D":"32","524A7A":"16","AB6D73":"25","AB4778":"-0,4","C4F07D":"7","C0017A":"143","CE727E":"4","C7F273":"6","918B7F":"12","EA1574":"2,05","E6C274":"27","EE6277":"11","E8CC7D":"5","EBB379":"7","63E47C":"86","6AB97E":"3","39FB77":"81","319371":"10","3A067C":"-9","3F9079":"3","3B3A79":"36","383979":"8","308876":"4","828071":"-7","4C4EBF":"15,3","483ABF":"7,25","4C08B1":"377","4FB8B1":"64","4FDDB2":"40","4F57B2":"-0,9","FDEFBF":"27","F6B8B1":"0,2","F3CCB1":"0,6","F76CBD":"81","FB21B9":"36","02DBB6":"0,88","7E16BF":"1,4","B8F0BD":"27","B37AB8":"0,1","143AB7":"0,93","1A08B5":"0,55","1918B5":"660","2909BF":"2,7","274CB0":"88","2045B7":"9","2013B5":"11","24D2BC":"47","DB4EB4":"-6","D3B8B2":"125","D5F1B9":"0,94","5647B4":"7","5572B4":"-5,8","5BD3BB":"4","540ABC":"5","510AB3":"-3,4","5F6CB3":"26","A012B5":"49","A594B5":"18,4","AEDABA":"72","A87EB6":"64","93D4B2":"-130","9FBBBD":"64","95FFBA":"1,6","9CDEBC":"3","94AFB9":"38","EF00B1":"25","6D06B0":"4","6E4FB2":"406","68A7BC":"64","822BB2":"80","8F4FB6":"5","863CB6":"4","450B16":"125","45FF18":"14","F7E414":"212","F0B117":"-94","F35611":"12","FD2A15":"8","FD331C":"42900","FE8A19":"32","0CA31E":"80","011E16":"3","0DA313":"27","725B1B":"0,96","74C519":"142","7A7116":"126","B68C17":"129","B1CA1D":"49","B54715":"2","B2201A":"81","B1E01A":"48","B77C16":"13","BA5C16":"68","B0E713":"25","1DC714":"24","1C4217":"-0,8","1DFD1B":"34","1AB01B":"243","171C1C":"44","53C614":"27","52251A":"20,16","A3751A":"63","A5161A":"32","CCDC14":"12","C24B1A":"0,7","C1231C":"17,1","C4D018":"5","9AB210":"81","916711":"-55","94FE12":"2,1","9D8F1D":"32","EEC21F":"90","E46411":"6","E0621D":"20","EA0419":"-0,4","3B531C":"25","33EA1C":"6,75","3B3E1E":"6","3DF513":"0,88","38A413":"0,86","806C14":"8","895412":"242","8FAB1D":"6","4A1F2B":"49","418E22":"0,32","4B9B29":"5","F0B92B":"11","06AC29":"17,5","7ADF27":"260","7C8727":"0,5","7EE52B":"68","78C522":"0,92","7DEA2D":"27","76122A":"4","73C42C":"0,8","7BFD23":"13","BB8327":"56","B41B2B":"16","BEC321":"1,5","BC3721":"36","B55A23":"-1,2","171D20":"27","173A22":"4","26C62D":"40","28B325":"32","2EB028":"0,3","DC3C24":"48","D0D22F":"25","D38823":"0,4","57DE2A":"0,74","A9F422":"0,9","A54F2A":"0,78","A81C2A":"5,25","A10E2C":"0,8","A62B2C":"176","CEB524":"77","C45525":"0,5","931C20":"24","98802B":"-1,95","9CEB2A":"3","929129":"49","E7732F":"25","6D0827":"26500","681C2E":"9","38B020":"81","38EF21":"16","331D29":"125","8C8720":"0,3","84E022":"0,7","80FB25":"28","8A6326":"0","4994D3":"1,75","FFD2DB":"47000","FBDAD3":"1,16","0E99DD":"0,5","7FDDD5":"0,95","B2E2D7":"363","B916D1":"0,4","14A8D1":"24","1E12D2":"22","1FC5DE":"122","2DA8D7":"125","2FF9D2":"118","2808DC":"6,4","257FDE":"0","2B8BDE":"53","27DDD8":"-0,68","D4ECD4":"20","D91FD7":"53","D69DD7":"5","DAC4D1":"16","DB17DA":"5","DD25DA":"30","DD88DC":"147","D544D6":"40","54B8DF":"7","5821D7":"109","53BBD2":"648","5E6CD2":"32","5F5DDD":"4","505BDC":"7","AA49DF":"-2,7","ACB5DF":"0,96","AFE6DF":"8,16","CC5DD4":"15","C636D7":"42","CC13D8":"-2","E0EAD5":"98","EAFBD3":"9","6CC2D0":"1,4","63A0D7":"8","6DEBD3":"64","36ECD2":"26","3519DC":"148","320BD9":"6","3768DE":"125","30E6D6":"3","3F04D3":"81","3D7BD8":"32","8D52DF":"104","8F0AD7":"12,5","81F6DE":"459","40F35B":"20","4A0C5D":"34","49215A":"420","F1E75D":"5","FD4058":"7","0EDF5F":"-1,8","0DAE5F":"6","0C275B":"8,75","0FB852":"27","05EE5C":"-11","0B1558":"5","7A8250":"6","7B0355":"-22","7BD659":"0,7","11F251":"0,5","1D3859":"4","2B9358":"125","D06250":"8","DFEC59":"3","530C50":"125","5C0C5A":"9","5CEE5E":"0,88","A2285A":"62500","C3D559":"-15","CDBC58":"2","94925B":"7","994158":"95","9BA958":"13","E9D652":"4","EEB25C":"378","EEA95C":"0,25","EDC956":"348","696950":"58500","61D051":"5","6B6359":"24","676056":"49","3FA752":"-31","33105C":"0,84","805657":"0,8","808A59":"19","8E355E":"0,92","842158":"65","4413AF":"7,5","4411A2":"70","4FB6A5":"0,72","4052A9":"81","F594AC":"21","FEC9A6":"90","0A76A0":"-139","0EC0AC":"0,5","0E7DA8":"15","0068A8":"9","79A9AD":"4,5","7CD3A9":"62","B011A1":"34700","B3F4AC":"0,6","1A17AF":"324","109DA1":"98","151DAD":"0,9","1FC3AA":"-1,05","121FA3":"4","1276A8":"33","2E00AB":"8","2438AC":"22","230AA3":"96","D96BAF":"44","D5C7AD":"8","D670AC":"25","5B98AB":"-60","58E2A1":"6","5FF5AA":"27","5233A3":"1,9","A2EFAF":"25","A802A3":"8","94CFA6":"2","93DEA8":"3","94ADA8":"180","E7FEA4":"2","EBC2A7":"0,3","689DAF":"52","6B40A0":"-0,5","66A5A3":"74","3CEAAF":"67","338AAF":"9","3F7DA0":"60","3E05A1":"35","3642AA":"81","39BCA6":"30","35B3A3":"0,45","4AE9CB":"0,1","4286C2":"8","4647CD":"18","46ABC3":"0,8","4963C3":"12","FE12CB":"8","F932CB":"-8","F63ACC":"0,25","F18DC8":"-0,6","0630C4":"16","0578C0":"21","003CC0":"40,81","7477C0":"220","7643C1":"11","75A3CA":"2","B6E3CB":"9","1527C7":"1,05","148EC1":"72","1790CC":"81","264CC0":"0,9","2CA8C0":"9","2FE0C9":"12","D6F8CF":"24,5","DDBCCB":"9","DE80C5":"70,29","5B34C1":"-5","5DE6C3":"20","AA4DCC":"162","C609C4":"10,5","C3EEC0":"12","CA1AC7":"0,2","C0F8C9":"-0,3","C8CCC9":"95","C81FCE":"16","C730CE":"50","9DBFCB":"64","E44CC2":"25","E8D2CA":"14","E023CC":"2,8","6BF5C7":"2","6839CB":"33","6927C5":"125","634AC8":"630","3E2FC4":"9","8E2CC0":"45","4AD994":"16","43A391":"7","440992":"4","403F9D":"0,25","465498":"64","FA3992":"36","F4529D":"85","F8CA9A":"3,3","00B494":"8","078690":"0,95","04BD97":"81","0C4392":"16","0A799D":"0,8","7A2A9D":"-0,1","7BF396":"25","7E8F96":"390","BA139F":"63","BBAB97":"124","B7C29D":"2","BD7E95":"-0,1","1D7C97":"-50","2EC590":"3,75","2EBA9A":"49","D0099F":"0,86","D99199":"9","571A91":"0,3","51A69E":"8","AD359F":"0,55","A76D9D":"0,9","A74393":"24","C0899B":"27","CA1891":"72","CF739A":"0,98","C6B499":"16","945291":"0,52","EDC29B":"112,5","E70E95":"0,24","E44E96":"36","687290":"64","6E929D":"12","34D194":"68","325E90":"0,2","3C5997":"3","32029B":"-5","36269B":"16","3D5E95":"64","33759E":"50","4749E0":"125","4729EB":"8","493DE3":"7","FFC5E0":"81","FABBE7":"0,91","F2B2E6":"8","0673E1":"30","7840E0":"-13","7B5DEC":"0,65","7545EE":"12","BD19E5":"-5,5","B8D3EE":"10","B40EE6":"27","1BF2E1":"2","10A0E2":"46","1862E5":"20","124EEE":"112","160CE6":"30","1BEFE3":"9","2933EB":"56","29EFE2":"0,98","22B4EE":"14","26A8E8":"8","5D11ED":"27","534EEA":"0,91","5719EA":"14,7","518EE9":"6","5CACE6":"12","A0EBE9":"30","C5D1E4":"6","C2E4EF":"0,9","CE37E1":"0,95","C702ED":"36,85","C540E6":"18","9B37E4":"4,9","9860EB":"0,71","9C5CE2":"39","9843EE":"0,5","9570E3":"10,1","EDC1E8":"3","6DD5E4":"11","6BA8ED":"0","3687E2":"81","3294EE":"60","3D6EE6":"1,2","85B5E0":"4,5","44D064":"80","4D2F62":"81","F63764":"0,6","FC5569":"0,89","FFB268":"144","087E6E":"5","72F565":"22","BD0564":"19","B1D764":"0,88","B95C64":"32","B3AB64":"7","BAD167":"0,1","18C060":"2","12AD6B":"58,32","1C7C6C":"105","272A6B":"64","274769":"45","D45061":"9","DE0166":"11","D61E68":"-10,25","5E9E64":"0","5C8260":"2,5","54576D":"-4,5","5AA665":"2","5FA26E":"0","5B8968":"20","A12F6D":"32","A10E69":"3,6","A8926E":"-1,5","ADAB68":"68","C46561":"2","920267":"16","940661":"54500","97FE63":"20","E4CE6B":"9","602564":"13","68CD6B":"-5","636D61":"1,25","65D36D":"10","63126C":"16","30AD6B":"2","36E26B":"12","375E63":"5","85A862":"432","471D3F":"121","46C337":"5","4C963D":"12","43783E":"64","F4E63B":"12,5","F54232":"38800","F4EE3A":"15","F42D3E":"0,15","0F0437":"32","0F7331":"9","016532":"0,94","099D3E":"6","7B1530":"-1,15","70E537":"3,5","791C3A":"4","76FB33":"-3,5","B46B39":"0,7","B1D433":"15","B80B38":"4","29443B":"0,25","2A133B":"27","2FA13A":"54","265E3E":"25","D61334":"8","DA0135":"-0,1","DCB235":"16","D69B35":"30","D09E3C":"17,25","D5ED33":"1,15","5E113B":"4,5","573039":"36","C61C32":"16","9B2235":"25","9A983C":"125","936F39":"3","9AC933":"81","E1A33F":"0,5","E1A535":"81","652B37":"7","328539":"30","8D0831":"405","8B9D31":"378","8F6C3D":"16,12","46638B":"100","FFDB8F":"8","F62180":"5","F0D18B":"5","FC348B":"390","FCB38D":"2","06A484":"-9","01DB8F":"-10,6","0B6487":"108","050586":"0,9","0F5B83":"-1,9","06A483":"8","777883":"0,78","BDCC81":"-4,5","201E89":"35","2ACF89":"8","D8F884":"0,54","53AB87":"49","572D8D":"32","5BEE8E":"-4","5BA988":"40","AB478F":"86","AAF280":"16","A6EB8D":"0,81","A3C889":"20","C0A48A":"0,5","C3738C":"9,4","C10B89":"42","C9BA83":"-3,5","91D482":"65","9FAA8C":"54","9B2289":"29","92BB8E":"7","99D38E":"13,3","91C286":"194","EF268C":"372","E56089":"4","66E684":"131","693D82":"8","683285":"0,48","6D2489":"4","6E9B8E":"16","3A4787":"19,84","31A689":"22","8C8F82":"6","8BCB8D":"18","86A786":"44","8EFD83":"7","9CB749":"12","6380F3":"14","A63D02":"4","C3F608":"8","D35E73":"15","BE6ABB":"14","286410":"14,4","E08426":"360/17","608A20":"240/17","16CCD8":"240/13","A230D2":"16,8","E6B259":"10","6172A7":"12","30EFAE":"13","2924CE":"20,16","2038C3":"6","53FFC0":"20","F50997":"9","70D39F":"14","95FF9C":"180/13","409469":"14","0EB766":"10","8DCB6C":"120/13","BE1C32":"33,6","273438":"18","E45C8A":"16"};
const testSets={"12":[[{"code":"2FB845","options":["13","16","14","15"]},{"code":"F4529D","options":["77","93","85","101"]},{"code":"86FCF3","options":["27540","33660","36720","30600"]},{"code":"66E684","options":["157","131","118","144"]},{"code":"C46561","options":["4","2","3","1"]},{"code":"087E6E","options":["7","5","4","6"]},{"code":"842158","options":["71","59","65","77"]},{"code":"940661","options":["54500","49050","65400","59950"]},{"code":"91C286","options":["194","232","213","175"]},{"code":"6D06B0","options":["4","3","6","5"]}],[{"code":"338AAF","options":["11","9","10","8"]},{"code":"994158","options":["113","86","95","104"]},{"code":"FD331C","options":["51480","38610","42900","47190"]},{"code":"510C4E","options":["-41","-53","-45","-49"]},{"code":"375E63","options":["7","4","6","5"]},{"code":"2013B5","options":["11","12","10","13"]},{"code":"EDD84B","options":["-71","-65","-53","-59"]},{"code":"B011A1","options":["31230","34700","41640","38170"]},{"code":"F0B117","options":["-94","-76","-85","-103"]},{"code":"E7FEA4","options":["3","4","2","1"]}],[{"code":"494C47","options":["6","7","4","5"]},{"code":"274769","options":["45","41","49","53"]},{"code":"696950","options":["64350","58500","70200","52650"]},{"code":"C8CCC9","options":["95","104","86","113"]},{"code":"DFF702","options":["3","4","1","2"]},{"code":"D69DD7","options":["6","4","7","5"]},{"code":"3D880F","options":["75","68","89","82"]},{"code":"23D305","options":["20160","26880","24640","22400"]},{"code":"1FC5DE","options":["122","134","146","110"]},{"code":"7C8727","options":["0","1,5","1","0,5"]}]],"10":[[{"code":"492BF7","options":["0,65","0,7","0,3","0,15"]},{"code":"FABBE7","options":["0,955","0,09","0,91","0,455"]},{"code":"F63ACC","options":["0,125","0,75","0,625","0,25"]},{"code":"7B5DEC","options":["0,35","0,325","0,65","0,825"]},{"code":"016532","options":["0,06","0,94","0,97","0,47"]},{"code":"B46B39","options":["0,3","0,7","0,85","0,35"]},{"code":"46334D","options":["0,5","0,25","0,75","0,6"]},{"code":"050586","options":["0,45","0,95","0,9","0,1"]},{"code":"C0A48A","options":["0,6","0,75","0,5","0,25"]},{"code":"AF1E46","options":["0,1","0,05","0,55","0,9"]}],[{"code":"FC5569","options":["0,11","0,945","0,89","0,445"]},{"code":"65D842","options":["0,9","0,95","0,1","0,45"]},{"code":"36F14B","options":["0,9","0,4","0,8","0,2"]},{"code":"078690","options":["0,05","0,95","0,975","0,475"]},{"code":"8C8720","options":["0,7","0,15","0,3","0,65"]},{"code":"AD359F","options":["0,775","0,55","0,45","0,275"]},{"code":"A6EB8D","options":["0,405","0,81","0,19","0,905"]},{"code":"33105C","options":["0,42","0,92","0,16","0,84"]},{"code":"1A08B5","options":["0,55","0,275","0,775","0,45"]},{"code":"38A413","options":["0,14","0,43","0,93","0,86"]}],[{"code":"403F9D","options":["0,75","0,625","0,25","0,125"]},{"code":"2EB028","options":["0,15","0,65","0,7","0,3"]},{"code":"C0AE4C","options":["0,99","0,02","0,98","0,49"]},{"code":"FFCFFF","options":["0,95","0,975","0,05","0,475"]},{"code":"40C973","options":["0,08","0,92","0,46","0,96"]},{"code":"ACB5DF","options":["0,98","0,96","0,04","0,48"]},{"code":"571A91","options":["0,7","0,15","0,65","0,3"]},{"code":"29D579","options":["0,05","0,9","0,1","0,55"]},{"code":"AD5102","options":["0,8","0,9","0,2","0,4"]},{"code":"C2E4EF","options":["0,45","0,9","0,1","0,95"]}]],"17":[[{"code":"4F5745","options":["105","127","116","138"]},{"code":"AA4DCC","options":["146","178","162","194"]},{"code":"DC3C24","options":["48","44","56","52"]},{"code":"B68C17","options":["117","153","141","129"]},{"code":"148EC1","options":["65","79","86","72"]},{"code":"444775","options":["60","65","55","50"]},{"code":"109DA1","options":["116","107","89","98"]},{"code":"EDC29B","options":["112","113,5","112,5","113"]},{"code":"6839CB","options":["36","30","33","39"]},{"code":"0B6487","options":["98","108","128","118"]}],[{"code":"8F0AD7","options":["13","13,5","12,5","12"]},{"code":"FEC9A6","options":["108","81","90","99"]},{"code":"C0017A","options":["143","171","129","157"]},{"code":"D6F8CF","options":["24,5","25,5","25","24"]},{"code":"3E05A1","options":["41","38","35","32"]},{"code":"C6D6F9","options":["89","107","98","116"]},{"code":"39FB77","options":["89","97","73","81"]},{"code":"4CAF07","options":["41","40","40,5","41,5"]},{"code":"A3751A","options":["75","57","69","63"]},{"code":"895412","options":["266","218","242","290"]}]],"8":[[{"code":"450B16","options":["137","149","113","125"]},{"code":"A802A3","options":["7","9","10","8"]},{"code":"0F7331","options":["11","8","10","9"]},{"code":"09EE70","options":["9","10","11","8"]},{"code":"FDEFBF","options":["25","27","31","29"]},{"code":"F2B2E6","options":["10","7","8","9"]},{"code":"524A7A","options":["18","15","17","16"]},{"code":"4FDDB2","options":["44","48","40","36"]},{"code":"51A69E","options":["10","8","7","9"]},{"code":"F76CBD","options":["73","97","81","89"]}],[{"code":"7F0B7E","options":["7","10","8","9"]},{"code":"9AB210","options":["73","97","89","81"]},{"code":"B3790C","options":["42","39","36","33"]},{"code":"3D7BD8","options":["38","29","32","35"]},{"code":"FA3992","options":["39","42","36","33"]},{"code":"A12F6D","options":["35","32","38","29"]},{"code":"3B531C","options":["29","27","23","25"]},{"code":"B213FA","options":["38","32","29","35"]},{"code":"272A6B","options":["64","70","58","76"]},{"code":"EF00B1","options":["27","25","29","23"]}],[{"code":"4D2F62","options":["73","97","81","89"]},{"code":"B40EE6","options":["27","31","25","29"]},{"code":"75A243","options":["27","25","23","29"]},{"code":"0CA31E","options":["96","88","80","72"]},{"code":"1FCC0B","options":["64","58","76","70"]},{"code":"A012B5","options":["57","53","45","49"]},{"code":"36269B","options":["16","17","18","15"]},{"code":"04BD97","options":["73","89","81","97"]},{"code":"383979","options":["9","7","8","10"]},{"code":"1B7BF7","options":["10","8","7","9"]}]],"6":[[{"code":"0F5B83","options":["-2","-1,8","-1,9","-1,7"]},{"code":"8F6C3D","options":["16,16","16,2","16,08","16,12"]},{"code":"1527C7","options":["1,05","1,1","1","1,15"]},{"code":"3A4787","options":["19,84","19,92","19,88","19,8"]},{"code":"21014E","options":["14,5","14,3","14,4","14,2"]},{"code":"C702ED","options":["36,8","36,95","36,9","36,85"]},{"code":"06AC29","options":["17","17,5","18","18,5"]},{"code":"1FC3AA","options":["-1,1","-1,05","-0,95","-1"]}]],"15":[[{"code":"5256FC","options":["110","120","90","100"]},{"code":"F35611","options":["13","11","14","12"]},{"code":"C10B89","options":["46","50","42","38"]},{"code":"36ECD2","options":["26","24","28","30"]},{"code":"760845","options":["8","11","10","9"]},{"code":"160CE6","options":["36","30","33","27"]},{"code":"A0EBE9","options":["36","33","27","30"]},{"code":"C3EEC0","options":["11","13","14","12"]},{"code":"F6B402","options":["22","20","18","24"]},{"code":"D4ECD4","options":["18","24","22","20"]}],[{"code":"328539","options":["36","30","33","27"]},{"code":"1E12D2","options":["26","22","20","24"]},{"code":"265E3E","options":["25","29","27","23"]},{"code":"B1D433","options":["15","17","14","16"]},{"code":"F594AC","options":["19","25","21","23"]},{"code":"0E7DA8","options":["14","17","15","16"]},{"code":"A74393","options":["24","26","28","22"]},{"code":"916443","options":["19","17","18","20"]},{"code":"9B2289","options":["27","29","33","31"]},{"code":"38EF21","options":["17","15","16","18"]}],[{"code":"5E7907","options":["63","75","57","69"]},{"code":"760E4B","options":["16","18","19","17"]},{"code":"BB7A45","options":["33","30","27","36"]},{"code":"1276A8","options":["36","33","39","30"]},{"code":"7BFD23","options":["12","14","15","13"]},{"code":"D544D6","options":["36","48","44","40"]},{"code":"5F6CB3","options":["24","30","26","28"]},{"code":"1DFD1B","options":["40","31","37","34"]},{"code":"CC5DD4","options":["17","14","16","15"]},{"code":"0DA313","options":["27","31","29","25"]}]],"9":[[{"code":"4318F0","options":["10","8","11","9"]},{"code":"06A484","options":["-9","-8","-10","-7"]},{"code":"EA4046","options":["4","3","5","2"]},{"code":"BD19E5","options":["-4,5","-6","-5,5","-5"]},{"code":"27B2F1","options":["0","1","-1","2"]},{"code":"BD7B08","options":["2","0","-1","1"]},{"code":"69EC44","options":["-4","-3","-1","-2"]},{"code":"E1A33F","options":["1","1,5","0,5","0"]},{"code":"DB4EB4","options":["-4","-7","-5","-6"]},{"code":"5572B4","options":["-5,6","-5,8","-5,4","-6"]}],[{"code":"1C4217","options":["-0,8","-0,6","-1","-0,4"]},{"code":"5BEE8E","options":["-3","-4","-5","-2"]},{"code":"94925B","options":["6","9","8","7"]},{"code":"36E26B","options":["14","12","13","11"]},{"code":"28287F","options":["-0,7","-0,8","-0,5","-0,6"]},{"code":"3A067C","options":["-7","-10","-8","-9"]},{"code":"636D61","options":["1","1,75","1,5","1,25"]},{"code":"257FDE","options":["-1","0","2","1"]},{"code":"05EE5C","options":["-9","-11","-10","-12"]},{"code":"CC13D8","options":["-2","-1","0","-3"]}],[{"code":"8A6326","options":["2","0","-1","1"]},{"code":"EBB379","options":["9","6","7","8"]},{"code":"D61334","options":["8","7","9","10"]},{"code":"4994D3","options":["2,25","1,75","1,5","2"]},{"code":"F18DC8","options":["-0,4","-0,2","-0,8","-0,6"]},{"code":"4F57B2","options":["-1","-0,8","-0,7","-0,9"]},{"code":"8B0E46","options":["4","5","2","3"]},{"code":"B0D648","options":["-11","-13","-12","-10"]},{"code":"E51F08","options":["13","12","10","11"]},{"code":"BD7E95","options":["0,1","-0,1","0","-0,2"]}]],"14":[[{"code":"1F7343","options":["50","42","46","54"]},{"code":"ACC044","options":["11","12","10","9"]},{"code":"8D0831","options":["485","445","365","405"]},{"code":"EF268C","options":["409","446","335","372"]},{"code":"308876","options":["5","4","3","6"]},{"code":"B1E01A","options":["48","44","52","56"]},{"code":"8F4FB6","options":["7","6","5","4"]},{"code":"8EC646","options":["486","534","438","582"]},{"code":"B2E2D7","options":["363","399","435","327"]},{"code":"6FB00A","options":["8","7","6","5"]}],[{"code":"6EAFF6","options":["49","45","37","41"]},{"code":"5C8260","options":["3,5","2","2,5","3"]},{"code":"A3E245","options":["316","421","386","351"]},{"code":"8B9D31","options":["341","452","415","378"]},{"code":"8EFD83","options":["8","7","9","6"]},{"code":"DA517E","options":["50","55","45","60"]},{"code":"61D051","options":["4","5","6","7"]},{"code":"53BBD2","options":["776","648","584","712"]},{"code":"7E8F96","options":["468","351","429","390"]},{"code":"F62180","options":["5","4","7","6"]}],[{"code":"171C1C","options":["40","52","48","44"]},{"code":"F1E75D","options":["4","7","5","6"]},{"code":"1AB01B","options":["267","243","219","291"]},{"code":"EDC956","options":["314","382","348","416"]},{"code":"C7F273","options":["8","6","7","5"]},{"code":"DDFA05","options":["47","43","51","39"]},{"code":"310245","options":["10","12","9","11"]},{"code":"81F6DE","options":["459","549","504","414"]},{"code":"4C08B1","options":["377","451","414","340"]},{"code":"C4D018","options":["5","4","7","6"]}]],"21":[[{"code":"30EFAE","options":["12","15","13","14"]},{"code":"68C109","options":["21","19","20","18"]},{"code":"0EB766","options":["9","12","11","10"]},{"code":"5B8968","options":["18","20","24","22"]},{"code":"BE6ABB","options":["15","16","14","13"]},{"code":"0578C0","options":["25","19","21","23"]},{"code":"409469","options":["15","13","14","16"]},{"code":"920267","options":["15","18","16","17"]},{"code":"28EEF7","options":["15","16","14","17"]},{"code":"E0621D","options":["18","22","20","24"]}]],"16":[[{"code":"80FB25","options":["28","30","26","32"]},{"code":"5821D7","options":["99","109","129","119"]},{"code":"7CD3A9","options":["56","68","62","74"]},{"code":"D96BAF","options":["52","48","40","44"]},{"code":"C2DCFD","options":["122","92","112","102"]},{"code":"3519DC","options":["134","148","176","162"]},{"code":"53AD0E","options":["15","17","18","16"]},{"code":"2FF9D2","options":["140","107","118","129"]},{"code":"5E6CD2","options":["35","32","29","38"]},{"code":"D91FD7","options":["53","58","48","63"]}],[{"code":"7A7116","options":["126","138","150","114"]},{"code":"1DC714","options":["22","24","28","26"]},{"code":"BC3721","options":["39","42","33","36"]},{"code":"BBAB97","options":["148","124","112","136"]},{"code":"74C519","options":["128","170","156","142"]},{"code":"5ED7FC","options":["33","36","30","39"]},{"code":"7EE52B","options":["68","74","62","80"]},{"code":"2438AC","options":["22","24","20","26"]},{"code":"10A0E2","options":["54","50","42","46"]},{"code":"39B2FC","options":["132","145","119","158"]}],[{"code":"66A5A3","options":["74","67","81","88"]},{"code":"24D2BC","options":["51","55","47","43"]},{"code":"E0EAD5","options":["107","89","98","116"]},{"code":"2933EB","options":["51","56","66","61"]},{"code":"91D482","options":["71","65","77","59"]},{"code":"752E75","options":["157","171","129","143"]},{"code":"58667F","options":["147","121","160","134"]},{"code":"34D194","options":["74","62","68","80"]},{"code":"DD88DC","options":["147","133","161","175"]},{"code":"AEDABA","options":["86","79","72","65"]}]],"23":[[{"code":"9CB749","options":["12","13","11","14"]},{"code":"95FF9C","options":["14/1","180/13","179/13","181/13"]},{"code":"E08426","options":["361/17","360/17","359/17","362/17"]},{"code":"E6B259","options":["12","9","11","10"]},{"code":"6172A7","options":["12","14","11","13"]},{"code":"608A20","options":["241/17","240/17","242/17","239/17"]},{"code":"C3F608","options":["10","9","7","8"]},{"code":"8DCB6C","options":["120/13","119/13","122/13","121/13"]},{"code":"BE1C32","options":["33,4","34","33,8","33,6"]},{"code":"6380F3","options":["15","16","13","14"]}],[{"code":"A230D2","options":["16,6","17,2","16,8","17"]},{"code":"2924CE","options":["20,2","20,12","20,24","20,16"]},{"code":"273438","options":["17","20","19","18"]},{"code":"286410","options":["14,2","14,4","14,6","14,8"]},{"code":"16CCD8","options":["241/13","239/13","242/13","240/13"]},{"code":"2038C3","options":["8","7","5","6"]},{"code":"F50997","options":["11","10","9","8"]},{"code":"E45C8A","options":["16","15","17","18"]},{"code":"D35E73","options":["17","16","15","14"]},{"code":"53FFC0","options":["20","18","24","22"]}]],"7":[[{"code":"D1557F","options":["11","10","9","8"]},{"code":"176BF4","options":["2","4","1","3"]},{"code":"D69B35","options":["33","27","30","36"]},{"code":"C45525","options":["1","0,5","1,5","0"]},{"code":"46638B","options":["100","90","120","110"]},{"code":"2E00AB","options":["10","9","7","8"]},{"code":"2B8BDE","options":["63","58","48","53"]},{"code":"92BB8E","options":["6","9","8","7"]},{"code":"440992","options":["4","3","5","6"]},{"code":"573039","options":["39","42","36","33"]}],[{"code":"DE0166","options":["13","10","11","12"]},{"code":"A63D02","options":["3","6","4","5"]},{"code":"5BA988","options":["48","36","40","44"]},{"code":"6DEBD3","options":["58","64","76","70"]},{"code":"2CA8C0","options":["9","8","11","10"]},{"code":"1C7C6C","options":["125","95","115","105"]},{"code":"81F1F8","options":["27","29","25","31"]},{"code":"B1CA1D","options":["57","53","49","45"]},{"code":"FC348B","options":["468","429","351","390"]},{"code":"4AD994","options":["15","18","16","17"]}],[{"code":"2AA50B","options":["22","24","20","26"]},{"code":"BAD167","options":["0,2","0,1","0,3","0"]}]]};
const testState={section:Object.keys(testSets)[0],variant:0,run:null};
function answerDetails(code){
  if(!Object.hasOwn(verifiedAnswers,code))return "";
  return `<details class="bank-answer"><summary>Посмотреть ответ</summary><p>${escapeHtml(verifiedAnswers[code])}</p></details>`;
}
const testStyle=document.createElement("style");
testStyle.textContent=`
.bank-answer{margin-top:12px;color:#473875}.bank-answer summary{cursor:pointer;font-weight:650}.bank-answer p{margin:5px 0 0;color:#181229}
.test-options{display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:7px;margin-top:13px;border:0;padding:0}
.test-options legend{margin-bottom:6px;font-weight:650}.test-options label{display:flex;gap:8px;align-items:center;padding:8px;border:1px solid #ded5ee;border-radius:8px}
.test-options label:has(input:checked){background:#eee5ff;border-color:#8056c7}
.test-result{background:#e8f5ee;border:1px solid #c8dfd2;padding:12px 16px;border-radius:10px;margin-bottom:12px}
.test-item-score{margin:10px 0 0;font-weight:650}.test-options input{accent-color:#5135a3}
`;
document.head.append(testStyle);
function viewTests(){
  const versionNow=++version;
  const {section,variant,run}=testState;
  const selectNumber=Object.keys(testSets).map(n=>{
    const item=sections.find(s=>s.n===Number(n));
    return `<option value="${n}" ${n===section?"selected":""}>№ ${n} · ${escapeHtml(item.title)}</option>`;
  }).join("");
  const selectVariant=testSets[section].map((_,i)=>`<option value="${i}" ${i===variant?"selected":""}>Тест ${i+1}</option>`).join("");
  app.innerHTML=hero("Тесты по ОГЭ","Выбирай один ответ в каждом задании. Результат появится после завершения теста.")+
    `<section class="panel"><div class="filters"><label>Номер ОГЭ<select id="test-section">${selectNumber}</select></label>
    <label>Тест<select id="test-variant">${selectVariant}</select></label></div>
    <div class="toolbar"><button class="btn primary" id="start-test">${run?"Начать заново":"Начать тест"}</button></div></section><div id="test-work"></div>`;
  const panel=document.querySelector("#test-work");
  document.querySelector("#test-section").onchange=event=>{
    testState.section=event.target.value;testState.variant=0;testState.run=null;viewTests();
  };
  document.querySelector("#test-variant").onchange=event=>{
    testState.variant=Number(event.target.value);testState.run=null;viewTests();
  };
  document.querySelector("#start-test").onclick=async()=>{
    panel.innerHTML='<p class="muted" role="status">Загружаем задания…</p>';
    const button=document.querySelector("#start-test");
    button.disabled=true;
    try{
      const data=await getSection(Number(section));
      if(versionNow!==version)return;
      const byId=new Map(data.tasks.map(task=>[task.code,task]));
      const questions=testSets[section][variant].map(entry=>({...entry,task:byId.get(entry.code)}));
      if(questions.some(question=>!question.task))throw new Error("Missing test task");
      testState.run={questions,picks:{},finished:false};
      viewTests();
    }catch{
      if(versionNow===version){
        panel.innerHTML='<p class="empty">Тест не загрузился. Попробуй начать ещё раз.</p>';
        button.disabled=false;
      }
    }
  };
  if(!run)return;
  const parts=run.questions.map(({task,options},i)=>{
    const item=card(task,{interactive:false}).replace(/<\/article>$/,"");
    const chosen=run.picks[task.code];
    const choices=options.map((option,j)=>`<label><input type="radio" name="q-${i}" value="${j}" ${chosen===j?"checked":""} ${run.finished?"disabled":""}>${escapeHtml(option)}</label>`).join("");
    const feedback=run.finished?`<p class="test-item-score">${options[chosen]===verifiedAnswers[task.code]?"Верно":"Правильный ответ: "+escapeHtml(verifiedAnswers[task.code])}</p>`:"";
    return item+`<fieldset class="test-options"><legend>Задание ${i+1} · Выбери ответ</legend>${choices}</fieldset>${feedback}</article>`;
  });
  const score=run.finished?run.questions.filter(q=>q.options[run.picks[q.code]]===verifiedAnswers[q.code]).length:null;
  panel.innerHTML=(run.finished?`<div class="test-result" role="status"><strong>Результат: ${score} из ${run.questions.length}</strong>${reportActions()}</div>`:"")+
    `<form id="test-form">${parts.join("")}${run.finished?"":`<div class="toolbar"><div id="test-progress" aria-live="polite">Отвечено: ${Object.keys(run.picks).length} из ${run.questions.length}</div><button class="btn primary" id="finish-test" type="submit">Завершить тест</button></div>`}</form>`;
  if(run.finished){
    wireTestReport(section,variant,run,score);
    return;
  }
  const form=document.querySelector("#test-form");
  const progress=document.querySelector("#test-progress");
  form.addEventListener("change",event=>{
    if(event.target.type!=="radio")return;
    const i=Number(event.target.name.slice(2));
    run.picks[run.questions[i].code]=Number(event.target.value);
    progress.textContent=`Отвечено: ${Object.keys(run.picks).length} из ${run.questions.length}`;
  });
  form.addEventListener("submit",event=>{
    event.preventDefault();
    if(Object.keys(run.picks).length!==run.questions.length){
      progress.textContent="Ответь на все задания.";
      const next=run.questions.findIndex(q=>!Object.hasOwn(run.picks,q.code));
      form.querySelector(`[name="q-${next}"]`)?.focus();
      return;
    }
    run.finished=true;viewTests();
    document.querySelector(".test-result").scrollIntoView({block:"start"});
  });
}

const teacherTelegram="https://t.me/vasymptota";
function reportActions(){
  return '<div class="report-buttons">'+
    '<button class="btn primary" type="button" id="copy-test-report">Скопировать отчёт</button>'+
    `<a class="btn report-link" href="${teacherTelegram}" target="_blank" rel="noopener">Открыть Telegram</a>`+
    '<a class="btn report-link" id="open-full-report">Полная работа</a></div>'+
    '<textarea id="report-text" class="report-text" readonly hidden aria-label="Отчёт для Telegram"></textarea>';
}
const reportStyle=document.createElement("style");
reportStyle.textContent=`
  .report-buttons{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
  .report-link{display:inline-flex;align-items:center;text-decoration:none}
  .report-text{width:100%;margin-top:10px;min-height:110px;padding:8px}
  .report-answers{display:flex;flex-wrap:wrap;gap:6px 20px;margin-top:12px;padding:10px;border-radius:8px;background:#f6f3fb}
  .report-answers p{margin:0}.report-correct{color:#196545}.report-incorrect{color:#9e342b}
`;
document.head.append(reportStyle);

function reportUrl(report){
  const payload=new TextEncoder().encode(JSON.stringify(report));
  const token=btoa(String.fromCharCode(...payload)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
  const url=new URL("index.html",location.href);
  url.hash="report="+token;
  return url.href;
}
const movedFromSix=new Set(["00B494","038EFE","03A10C","0673E1","06A483","09BC71","0B1558","0EC0AC","0FB852","11E6F2","124EEE","14A8D1","171D20","173A22","176BF4","1790CC","18C060","1918B5","19C376","1AA200","1C7C6C","1D3859","1D5205","217049","22B4EE","26A8E8","274CB0","29443B","2A133B","2AA50B","2ACF89","2B8BDE","2CA8C0","2E00AB","2EBA9A","2EDEFA","2FA13A","30AD6B","31A689","3294EE","331D29","3642AA","3798FF","38B020","39BCA6","3A65F7","3C5997","3CEAAF","3F04D3","3F9079","43783E","440992","44D064","455679","45FF18","465498","46638B","471D3F","4729EB","4816FE","49215A","4963C3","4A8273","4AD994","4B9B29","4FB8B1","505BDC","53AB87","54927D","5647B4","572D8D","573039","58E2A1","5BA988","5BD5F6","5CACE6","5D11ED","5DE6C3","5FF5AA","602564","63126C","634AC8","63A0D7","63E47C","65D36D","676056","6925F1","693D82","6B6359","6D2489","6DD5E4","6DEBD3","6E929D","6E9B8E","70D149","72120D","72F565","7477C0","75A3CA","7643C1","7ADF27","808A59","81F1F8","83E80F","863CB6","86A786","8BCB8D","8C8F82","8E2CC0","8EE344","8FAB1D","92BB8E","936F39","93DEA8","94ADA8","94CFA6","97FE63","9A983C","9BA958","9CDEBC","9DBFCB","A2EFAF","A3C889","A5161A","A63D02","A7BC0A","A87EB6","A9E845","ADAB68","B1CA1D","B2201A","B37AB8","B54715","B6E3CB","B77C16","B7C29D","B7F941","B80B38","B8CB79","B916D1","B95C64","BA139F","BAD167","BD0564","C0899B","C45525","C540E6","C5D1E4","C636D7","C81FCE","CA1891","CCDC14","CE727E","D1557F","D32446","D3B8B2","D5C7AD","D670AC","D69B35","D99199","DA6303","DCB235","DD25DA","DDBCCB","DE0166","DFEC59","E44CC2","E44E96","E4CBFC","E56089","E7732F","E8CC7D","E9D652","EAFBD3","ED0542","ED0F47","EDC1E8","EE6277","EE6BFB","EEC21F","EF17F5","F0D18B","F36046","F3CCB1","F484F4","F4EE3A","F6B8B1","FC348B","FE12CB","FFB268","FFC5E0","FFDB8F"]);
function decodeReport(){
  const m=/^#report=([A-Za-z0-9_-]{1,2048})$/.exec(location.hash);
  if(!m)return null;
  try{
    const token=m[1].replaceAll("-","+").replaceAll("_","/");
    const bytes=Uint8Array.from(atob(token),c=>c.charCodeAt(0));
    const data=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
    const validValue=/^-?\d+(?:,\d+|\/\d+)?$/;
    if(data?.v!==1||!Number.isInteger(data.section)||!sections.some(s=>s.n===data.section)||
       !Number.isInteger(data.variant)||data.variant<1||data.variant>99||
       !Array.isArray(data.picks)||data.picks.length<1||data.picks.length>10)return null;
    const seen=new Set();
    for(const entry of data.picks){
      if(!Array.isArray(entry)||entry.length!==2)return null;
      const [code,value]=entry;
      if(typeof code!=="string"||!Object.hasOwn(codes,code)||(codes[code]!==data.section&&!(data.section===6&&movedFromSix.has(code)))||
         !Object.hasOwn(verifiedAnswers,code)||seen.has(code)||
         typeof value!=="string"||value.length>60||!validValue.test(value))return null;
      seen.add(code);
    }
    return data;
  }catch{return null;}
}
function wireTestReport(section,variant,run,score){
  const report={v:1,section:Number(section),variant:variant+1,
    picks:run.questions.map(q=>[q.code,q.options[run.picks[q.code]]])};
  const link=reportUrl(report);
  const summary=report.picks.map(([code,value],i)=>{
    const correct=verifiedAnswers[code];
    return `${i+1}. ${code}: ${value}${value===correct?" ✓":` → ${correct}`}`;
  }).join("\n");
  const text=`ОГЭ по математике · № ${section} · тест ${variant+1}\nРезультат: ${score} из ${run.questions.length}\n\n${summary}\n\nПолная работа с условиями и ответами:\n${link}`;
  document.querySelector("#open-full-report").href=link;
  document.querySelector("#copy-test-report").onclick=async()=>{
    try{
      await navigator.clipboard.writeText(text);
      announce("Отчёт скопирован. Его можно вставить в Telegram.");
    }catch{
      const field=document.querySelector("#report-text");
      field.hidden=false;field.value=text;field.focus();field.select();
      announce("Нажми Ctrl + C, чтобы скопировать выделенный отчёт.");
    }
  };
}
async function viewTestReport(){
  const versionNow=++version;
  const report=decodeReport();
  if(!report){
    app.innerHTML=hero("Полная работа","Ссылка на отчёт повреждена или неполная.")+
      '<div class="empty"><a href="#tests">Открыть тесты</a></div>';
    return;
  }
  const score=report.picks.filter(([code,value])=>verifiedAnswers[code]===value).length;
  app.innerHTML=hero("Полная работа",`ОГЭ № ${report.section} · Тест ${report.variant}`)+
    `<p class="test-result"><strong>Результат по ответам из ссылки: ${score} из ${report.picks.length}</strong></p><div id="report-work"><p class="muted" role="status">Загружаем условия заданий…</p></div>`;
  const panel=document.querySelector("#report-work");
  try{
    const sources=await Promise.all([...new Set(report.picks.map(([code])=>codes[code]))].map(getSection));
    const byId=new Map(sources.flatMap(source=>source.tasks).map(task=>[task.code,task]));
    const tasks=await withShared(report.picks.map(([code])=>byId.get(code)));
    if(versionNow!==version)return;
    panel.innerHTML=tasks.map((task,i)=>{
      const value=report.picks[i][1];
      const correct=verifiedAnswers[task.code];
      return card(task,{interactive:false}).replace(/<\/article>$/,"")+
        `<div class="report-answers"><p><strong>Задание ${i+1}</strong></p><p>Ответ ученика: <strong>${escapeHtml(value)}</strong></p><p>Правильный ответ: <strong>${escapeHtml(correct)}</strong></p><p class="${value===correct?"report-correct":"report-incorrect"}">${value===correct?"Верно":"Ошибка"}</p></div></article>`;
    }).join("");
  }catch{
    if(versionNow!==version)return;
    panel.innerHTML='<div class="empty"><p>Условия не загрузились.</p><button class="btn">Повторить</button></div>';
    panel.querySelector("button").onclick=viewTestReport;
  }
}

render();
