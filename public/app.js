"use strict";
const $=id=>document.getElementById(id);
const STORE="juu-reading-journal-v1";
const names=["Jan","Feb","Mär","Apr","Mai","Jun","Jul","Aug","Sep","Okt","Nov","Dez"];
const fullMonths=["Januar","Februar","März","April","Mai","Juni","Juli","August","September","Oktober","November","Dezember"];
const statusNames={finished:"Beendet",partial:"Weitergelesen",paused:"Pausiert",reread:"Re-Read",dnf:"Abgebrochen"};
const statusColors={finished:"finished",partial:"active",paused:"paused",reread:"finished",dnf:"stopped"};
const formatNames={read:"Gelesen",podfic:"Podfic"};
const DEFAULT_TROPES=[
 "Slow Burn","Enemies to Lovers","Friends to Lovers","Mutual Pining","Hurt/Comfort","Angst","Fluff","Grumpy x Sunshine","Found Family","Fake Dating","Only One Bed","Soulmates","Fix-It","Canon Divergence","Alternate Universe","Established Relationship","Second Chance Romance","Forbidden Love","Opposites Attract","Idiots in Love","Unrequited Love","Secret Relationship","Marriage of Convenience","Arranged Marriage","Forced Proximity","Roommates","Rivals to Lovers","Strangers to Lovers","Love Triangle","Childhood Friends","Protective Character","Jealousy","Oblivious Characters","Secret Identity","Identity Reveal","Miscommunication","Comfort after Trauma","Happy Ending","Angst with a Happy Ending","Whump","Sickfic","Crack","Domestic Fluff","Slice of Life","Time Travel","Time Loop","Coffee Shop AU","College AU","Professor/Student","Modern AU","Historical AU","Fantasy AU","Crossover","Canon Compliant","Missing Scene","Post-Canon","Pre-Canon","Character Study","Road Trip","Fake Marriage","Case Fic","Kid Fic","POV Outsider","Enemies to Friends to Lovers","Friends to Enemies to Lovers","Love at First Sight","Reunion","Amnesia","Badass Characters","Action/Adventure"
];
const cleanTropeList=value=>{
 if(!Array.isArray(value)||value.length>100)return null;
 const result=[],seen=new Set();
 for(const item of value){if(typeof item!=="string"||!item.trim()||item.trim().length>80)return null;const name=item.trim(),key=name.toLocaleLowerCase("de-DE");if(!seen.has(key)){result.push(name);seen.add(key)}}
 return result;
};
const fmt=n=>Number(n).toLocaleString("de-DE");
const decimal=n=>Number(n).toLocaleString("de-DE",{maximumFractionDigits:1});
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")};
const safeUrl=s=>{try{const u=new URL(s);return ["https:","http:"].includes(u.protocol)?u.href:""}catch{return ""}};
const validDate=s=>{if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+"T00:00:00Z");return !isNaN(d)&&d.toISOString().slice(0,10)===s};
const clean=(s,max)=>String(s??"").trim().slice(0,max);
const cleanRecord=r=>{
 if(!r||typeof r!=="object"||!validDate(r.date)||!Number.isSafeInteger(r.words)||r.words<1||r.words>1000000000||!Object.hasOwn(statusNames,r.status))return null;
 if(r.endDate!=null&&r.endDate!==""&&(!validDate(r.endDate)||r.endDate<r.date))return null;
 if(r.format!=null&&r.format!==""&&!Object.hasOwn(formatNames,r.format))return null;
 const tropes=cleanTropeList(r.tropes??[]);if(!tropes)return null;
 return {id:clean(r.id,150)||uid(),date:r.date,words:r.words,status:r.status,...(r.endDate?{endDate:r.endDate}:{}),...(r.format?{format:r.format}:{}),title:clean(r.title,300),fandom:clean(r.fandom,160),ship:clean(r.ship,160),author:clean(r.author,160),url:safeUrl(r.url),rating:[1,2,3,4,5].includes(Number(r.rating))?Number(r.rating):null,notes:clean(r.notes,3000),tropes};
};
const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
let state={entries:window.initialJournal.reading.entries,goals:window.initialJournal.reading.goals,theme:window.initialJournal.reading.theme,customTropes:window.initialJournal.reading.customTropes||[]};
let readingRevision=window.initialJournal.reading.revision, readingQueue=Promise.resolve(true), readingBlocked=false;
let selectedYear=new Date().getFullYear(),view="overview",editing=null,toastTimer,storageHealthy=true;
let quickDraft=null;
let selectedLibraryTropes=[];
const suggestions={
 customFandoms:window.initialJournal.reading.customFandoms||[],
 customShips:window.initialJournal.reading.customShips||[]
};
const nameKey=name=>name.toLocaleLowerCase("de-DE");
function uniqueNames(names){
 const result=new Map();
 for(const name of names)if(name&&!result.has(nameKey(name)))result.set(nameKey(name),name);
 return [...result.values()];
}
function createPicker(id,{title,customLabel,example,defaults,saved,multiple=false}){
 const section=$(`${id}s-section`), initiallyOpen=section.open;
 section.innerHTML=`
  <summary class="tropes-summary"><span>${title}</span><span id="${id}-count"></span></summary>
  <label for="${id}-search">${title} suchen</label>
  <input id="${id}-search" type="search" placeholder="z. B. ${example}" autocomplete="off">
  <div id="${id}-options" class="trope-options" role="group" aria-label="Verfügbare ${title}"></div>
  <button type="button" class="linkbtn trope-more hidden" id="${id}-more">Mehr anzeigen</button>
  <div class="custom-trope">
   <label for="custom-${id}-input">${customLabel}</label>
   <div class="custom-trope-row">
    <input id="custom-${id}-input" maxlength="${multiple?80:160}" autocomplete="off" placeholder="${customLabel}">
    <button type="button" class="secondary" id="custom-${id}-add">Hinzufügen</button>
   </div>
   <p class="hint">Wird beim Speichern dieses Eintrags in deinem Konto hinterlegt.</p>
  </div>`;
 const search=$(`${id}-search`), input=$(`custom-${id}-input`), options=$(`${id}-options`), more=$(`${id}-more`);
 let selected=[],added=[],showAll=multiple;
 const choices=()=>uniqueNames([...added,...saved(),...defaults,...selected]);
 function showSelection(){
  const active=new Set(selected.map(nameKey));
  $(`${id}-count`).textContent=multiple?(selected.length?`${selected.length} ausgewählt`:""):selected[0]||"";
  for(const chip of options.querySelectorAll(".trope-chip"))chip.setAttribute("aria-pressed",active.has(nameKey(chip.textContent)));
 }
 function render(){
  const query=nameKey(search.value.trim());
  const names=choices().filter(name=>nameKey(name).includes(query));
  const visible=query||showAll?names:names.slice(0,24);
  options.innerHTML=visible.map(name=>`<button type="button" class="trope-chip" data-${id}="${esc(name)}">${esc(name)}</button>`).join("")||`<p class="hint">Keine passenden ${title} gefunden.</p>`;
  showSelection();
  more.classList.toggle("hidden",!!query||names.length<=24);
  more.textContent=showAll?"Weniger anzeigen":"Mehr anzeigen";
 }
 function add(){
  const value=input.value.trim();
  if(!value){input.focus();toast("Gib zuerst einen Namen ein.");return}
  const existing=choices().find(name=>nameKey(name)===nameKey(value));
  if(!existing){
   if(multiple&&saved().length+added.length>=50){toast("Du kannst bis zu 50 eigene Tropes speichern.");return}
   added.unshift(value);
  }
  const name=existing||value;
  selected=multiple?uniqueNames([...selected,name]):[name];
  input.value=search.value="";render();
 }
 search.addEventListener("input",render);
 search.addEventListener("keydown",event=>{if(event.key==="Enter")event.preventDefault()});
 options.addEventListener("click",event=>{
  const button=event.target.closest(".trope-chip");
  if(!button)return;
  const name=button.textContent;
  selected=button.getAttribute("aria-pressed")==="true"
   ?selected.filter(item=>nameKey(item)!==nameKey(name))
   :multiple?[...selected,name]:[name];
  showSelection();
 });
 more.addEventListener("click",()=>{showAll=!showAll;render()});
 $(`custom-${id}-add`).addEventListener("click",add);
 input.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();add()}});
 return {
  render,
  get value(){return multiple?[...selected]:selected[0]||""},
  get additions(){return [...added]},
  draft(){return {selected,added,open:section.open,query:search.value,input:input.value,showAll}},
  reset(value,draft){
   selected=draft?.selected??(multiple?[...(value||[])]:value?[value]:[]);
   added=draft?.added??[];showAll=draft?.showAll??multiple;
   section.open=draft?.open??initiallyOpen;search.value=draft?.query??"";input.value=draft?.input??"";
   render();
  }
 };
}
const fandomOptions={title:"Fandoms",customLabel:"Eigenes Fandom",example:"Star Trek",defaults:["Star Trek","Marvel","Harry Potter","DC","Criminal Minds","Glee"],saved:()=>suggestions.customFandoms};
const fandomPicker=createPicker("fandom",fandomOptions);
const shipPicker=createPicker("ship",{title:"Ships",customLabel:"Eigenes Ship",example:"Kirk/Spock",defaults:["Spirk","Prongsfoot"],saved:()=>suggestions.customShips});
const tropePicker=createPicker("trope",{title:"Tropes",customLabel:"Eigener Trope",example:"Slow Burn",defaults:DEFAULT_TROPES,saved:()=>state.customTropes,multiple:true});
const writingFandomPicker=createPicker("writing-fandom",fandomOptions);
function updateSuggestions(record,{customFandoms=[],customShips=[]}){
 suggestions.customFandoms=uniqueNames([...suggestions.customFandoms,...customFandoms,record.fandom]);
 suggestions.customShips=uniqueNames([...suggestions.customShips,...customShips,record.ship]);
 fandomPicker.render();writingFandomPicker.render();shipPicker.render();
}
function renderLibraryTropeOptions(){
 const query=$("library-trope-search").value.trim().toLocaleLowerCase("de-DE"),counts=new Map();
 for(const name of [...DEFAULT_TROPES,...state.customTropes,...state.entries.flatMap(r=>r.tropes||[])]){
  const key=name.toLocaleLowerCase("de-DE"),item=counts.get(key)||{name,count:0};
  item.count=state.entries.filter(r=>(r.tropes||[]).some(t=>t.toLocaleLowerCase("de-DE")===key)).length;
  counts.set(key,item);
 }
 const options=[...counts.values()].filter(item=>item.name.toLocaleLowerCase("de-DE").includes(query));
 $("library-trope-options").innerHTML=options.map(item=>'<label class="trope-filter-option"><input type="checkbox" value="'+esc(item.name)+'"'+(selectedLibraryTropes.includes(item.name)?" checked":"")+'><span>'+esc(item.name)+'</span><small>'+fmt(item.count)+'</small></label>').join("")||'<p class="hint">Keine Tropes gefunden.</p>';
 $("library-trope-filter-label").textContent=selectedLibraryTropes.length?(selectedLibraryTropes.length===1?"1 Trope gewählt":selectedLibraryTropes.length+" Tropes gewählt"):"Alle Tropes";
}
function saveState(additions={}){
 const snapshot=structuredClone({...state,...additions});
 readingQueue=readingQueue.then(async()=>{
  if(readingBlocked)return false;
  try{
   const response=await fetch("/api/journal/reading",{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify({...snapshot,revision:readingRevision})});
   if(!response.ok)throw Error(response.status===409?"Daten wurden auf einem anderen Gerät geändert. Sichere bei Bedarf ein JSON-Backup und lade die Seite neu.":"Speichern fehlgeschlagen. Sichere deine Daten als JSON und lade die Seite neu.");
   readingRevision=(await response.json()).revision;storageHealthy=true;return true;
  }catch(error){readingBlocked=true;storageHealthy=false;alert(error.message);return false}
 });
 return readingQueue;
}
function toast(message){$("toast").textContent=message;$("toast").classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").classList.remove("show"),3400)}
function applyTheme(){document.documentElement.dataset.theme=state.theme;$("theme").textContent=state.theme==="dark"?"☼":"☾";document.querySelector('meta[name="theme-color"]').content=state.theme==="dark"?"#18121b":"#fbf6f7"}
function addYears(){const ys=new Set([...Array.from($("year").options,o=>Number(o.value)),...state.entries.map(r=>Number(r.date.slice(0,4))),...(typeof writingYears==="function"?writingYears():[]),selectedYear]);$("year").innerHTML=Array.from(ys).sort((a,b)=>a-b).map(y=>'<option value="'+y+'">'+y+'</option>').join("");$("year").value=selectedYear}
function defaultDate(){return today().startsWith(String(selectedYear))?today():selectedYear+"-01-01"}
function getGoal(){const n=Number(state.goals[selectedYear]);return Number.isSafeInteger(n)&&n>=1?n:5000000}
function annual(){return state.entries.filter(r=>Number(r.date.slice(0,4))===selectedYear)}
function metrics(list){
 const words=list.reduce((s,r)=>s+r.words,0),finished=list.filter(r=>r.status==="finished"||r.status==="reread").length,days=new Set(list.map(r=>r.date)).size,months=Array(12).fill(0);
 list.forEach(r=>months[Number(r.date.slice(5,7))-1]+=r.words);
 const topMonth=months.indexOf(Math.max(...months)),longest=[...list].sort((a,b)=>b.words-a.words)[0],rated=list.filter(r=>r.rating!==null),avgRating=rated.length?rated.reduce((s,r)=>s+r.rating,0)/rated.length:null;
 return {words,finished,days,months,topMonth,longest,avgRating,rereads:list.filter(r=>r.status==="reread").length,entries:list.length};
}
function dateLabel(s){return new Date(s+"T12:00:00").toLocaleDateString("de-DE",{day:"2-digit",month:"short",year:"numeric"})}
function dateRange(r){return "Beginn: "+dateLabel(r.date)+(r.endDate?" · Ende: "+dateLabel(r.endDate):"")}
function empty(first,second){return '<div class="empty-state"><strong>'+esc(first)+'</strong>'+esc(second)+'</div>'}
function showView(name,scroll=true,discard=false){
 if(!["overview","library","reading-editor","writing","writing-editor","wrapped"].includes(name))name="overview";
 if(["reading-editor","writing-editor"].includes(view)&&name!==view){
  if(!discard&&!confirm("Eintrag verlassen? Nicht gespeicherte Änderungen gehen verloren."))return false;
  if(view==="reading-editor"){
   $("quick-entry-slot").append($("entry-panel"));resetForm();
   if(quickDraft){
    for(const [key,value] of Object.entries(quickDraft.fields)){const field=$("entry-form").elements.namedItem(key);if(field)field.value=value}
    $("more").open=quickDraft.more;
    fandomPicker.reset(null,quickDraft.fandom);
    shipPicker.reset(null,quickDraft.ship);
    tropePicker.reset(null,quickDraft.tropes);
    quickDraft=null;
   }
  }else restoreWritingDraft();
 }
 view=name;document.querySelectorAll(".view").forEach(s=>s.classList.toggle("hidden",s.id!==name));
 document.querySelectorAll("[data-view]").forEach(b=>{const active=b.dataset.view===(name==="reading-editor"?"library":name==="writing-editor"?"writing":name);b.classList.toggle("active",active);b.setAttribute("aria-current",active?"page":"false")});
 const headings={overview:["Ein Jahr voller Geschichten.","Jede gelesene Seite zählt – auch um drei Uhr morgens."],library:["Deine Geschichten.","Alle Einträge, Re-Reads und Leseerlebnisse an einem Ort."],"reading-editor":["Dein Leseeintrag.","Alle Angaben zu deiner Geschichte an einem Ort."],writing:["Deine eigenen Geschichten.","Halte fest, wie viele neue Wörter du geschrieben hast."],"writing-editor":["Dein Schreibeintrag.","Alle Angaben zu deiner Schreibsession an einem Ort."],wrapped:["Dein Reading & Writing Wrapped.","Dein Jahr als Leserin und Autorin."]};
 $("page-title").textContent=headings[name][0];$("page-subtitle").textContent=headings[name][1];if(scroll)window.scrollTo({top:0,behavior:"smooth"});render();return true;
}
function recordMarkup(r,actions=false){const title=r.title||"Ohne Titel",meta=[dateRange(r),statusNames[r.status],formatNames[r.format],r.fandom,r.ship,r.author?("von "+r.author):"",r.rating?"★ "+r.rating+"/5":""].filter(Boolean).join(" · "),tropes=(r.tropes||[]).map(name=>'<span class="trope-badge">'+esc(name)+'</span>').join("");return '<article class="record"><div class="record-main"><div class="record-title"><span class="status-dot status-'+statusColors[r.status]+'" aria-hidden="true"></span><span>'+esc(title)+'</span></div><div class="record-meta">'+esc(meta)+'</div>'+(tropes?'<div class="record-tropes" aria-label="Tropes">'+tropes+'</div>':"")+(actions&&r.notes?'<p class="record-notes">'+esc(r.notes)+'</p>':"")+(actions&&r.url?'<a href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">Fanfiction öffnen</a>':"")+'</div><div class="record-count">'+fmt(r.words)+'<div class="record-meta">Wörter</div></div>'+(actions?'<div class="record-actions"><button class="mini" data-edit="'+esc(r.id)+'">Bearbeiten</button><button class="mini del" data-delete="'+esc(r.id)+'">Löschen</button></div>':"")+'</article>'}
function newest(list){return [...list].sort((a,b)=>b.date.localeCompare(a.date)||state.entries.indexOf(b)-state.entries.indexOf(a))}
function ranking(list,key,id,label="Wörter"){let counts=new Map();list.forEach(r=>{let name=r[key].trim();if(!name)return;let k=name.toLocaleLowerCase("de-DE");const a=counts.get(k)||{name,words:0};a.words+=r.words;counts.set(k,a)});let items=[...counts.values()].sort((a,b)=>b.words-a.words||a.name.localeCompare(b.name,"de")).slice(0,6);const total=items.reduce((s,r)=>s+r.words,0);$(id).innerHTML=items.length?items.map(r=>'<div><div class="rankrow"><span>'+esc(r.name)+'</span><strong>'+fmt(r.words)+' '+esc(label)+'</strong></div><div class="ranktrack"><div class="rankbar" style="width:'+Math.round(100*r.words/items[0].words)+'%"></div></div></div>').join(""):empty("Noch keine Angaben",key==="fandom"?"Ergänze Fandoms bei deinen Leseeinträgen.":key==="ship"?"Ergänze Ships bei deinen Leseeinträgen.":"Ergänze Autor:innen bei deinen Leseeinträgen.");return {items,total}}
function detail(label,value){return '<div class="detail-line"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>'}
function wrappedStat(label,value,note=""){return '<article class="wrapped-stat"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong>'+(note?'<small>'+esc(note)+'</small>':"")+'</article>'}
function wrappedBars(items,{kind="words",suffix="Wörter"}={}){
 const max=Math.max(0,...items.map(item=>item.value));
 return items.map(({label,value})=>{
  const unit=value===1&&suffix==="Einträge"?"Eintrag":suffix;
  const count=fmt(value)+(unit?" "+unit:"");
  return '<div class="wrapped-bar-row"><div class="wrapped-bar-label"><span>'+esc(label)+'</span><strong>'+esc(count)+'</strong></div><div class="wrapped-bar-track" role="img" aria-label="'+esc(label+": "+count)+'"><span class="wrapped-bar-fill '+esc(kind)+'" style="width:'+Math.round(max?value/max*100:0)+'%"></span></div></div>';
 }).join("");
}
function streakLength(days){
 let best=0,current=0,previous=null;
 for(const day of days){const time=Date.parse(day+"T00:00:00Z");current=previous!==null&&time-previous===86400000?current+1:1;best=Math.max(best,current);previous=time}
 return best;
}
function renderWrapped(list,m,goal){
 const pct=goal?Math.round(m.words/goal*100):0;
 $("wrap-title").textContent="Dein "+selectedYear+" in Worten.";$("wrap-words").textContent=fmt(m.words);$("wrap-books").textContent=decimal(m.words/80000)+" Buchäquivalente à 80.000 Wörter";
 $("wrap-finished").textContent=fmt(m.finished);$("wrap-days").textContent=fmt(m.days);$("wrap-goal").textContent=decimal(m.words/goal*100)+" %";
 const days=[...new Set(list.map(r=>r.date))].sort(),dayWords=new Map();
 list.forEach(r=>dayWords.set(r.date,(dayWords.get(r.date)||0)+r.words));
 const months=m.months,activeMonths=months.filter(n=>n>0).length,topMonth=m.words?months.indexOf(Math.max(...months)):-1;
 const weekdays=Array(7).fill(0);
 days.forEach(day=>{const dayOfWeek=new Date(day+"T00:00:00Z").getUTCDay();weekdays[(dayOfWeek+6)%7]++});
 const streak=streakLength(days),avgDay=m.days?Math.round(m.words/m.days):0,avgEntry=list.length?Math.round(m.words/list.length):0;
 const weekdaysNames=["Mo","Di","Mi","Do","Fr","Sa","So"],weekdayMax=Math.max(1,...weekdays);
 $("reading-habits").innerHTML=wrappedStat("Längste Leseserie",fmt(streak),"Tage am Stück")+wrappedStat("Ø pro Lesetag",m.days?fmt(avgDay):"0","Wörter")+wrappedStat("Aktive Monate",fmt(activeMonths),"von 12")+wrappedStat("Ø pro Eintrag",list.length?fmt(avgEntry):"0","Wörter");
 $("reading-months").innerHTML=wrappedBars(months.map((value,index)=>({label:fullMonths[index],value})));
 $("reading-best-month").textContent=topMonth>=0?"Stärkster Monat: "+fullMonths[topMonth]+" · "+fmt(months[topMonth])+" Wörter":"Noch keine Lesemonate erfasst.";
 const totalWords=m.words||0,formats=[["Gelesen","read"],["Podfic","podfic"],["Keine Angabe",""]];
 $("reading-formats").innerHTML=formats.map(([label,format])=>{const entries=list.filter(r=>(r.format||"")===format),words=entries.reduce((sum,r)=>sum+r.words,0),share=totalWords?Math.round(words/totalWords*100):0;return '<div class="format-row"><div><span class="format-dot '+(format||"unknown")+'"></span><span>'+label+'</span><strong>'+fmt(words)+' Wörter</strong></div><small>'+fmt(entries.length)+' '+(entries.length===1?"Eintrag":"Einträge")+'<span>'+share+' %</span></small></div>'}).join("");
 const statuses=[["Beendet","finished"],["Weitergelesen","partial"],["Pausiert","paused"],["Re-Read","reread"],["Abgebrochen","dnf"]];
 $("reading-statuses").innerHTML=statuses.map(([label,status])=>detail(label,fmt(list.filter(r=>r.status===status).length)+" Einträge")).join("");
 const weekdaysMarkup=weekdays.map((value,index)=>'<div class="weekday"><strong>'+value+'</strong><span class="weekday-bar"><i style="height:'+Math.round(value/weekdayMax*100)+'%"></i></span><small>'+weekdaysNames[index]+'</small></div>').join("");
 const maxWeek=Math.max(...weekdays),mostDays=maxWeek?weekdays.map((value,index)=>value===maxWeek?["Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag","Sonntag"][index]:null).filter(Boolean).join(", "):"–";
 $("reading-weekdays").innerHTML=weekdaysMarkup;
 $("reading-rhythm-details").innerHTML=detail("Häufigste Lesetage",mostDays)+detail("Erster erfasster Lesetag",days.length?dateLabel(days[0]):"–")+detail("Letzter erfasster Lesetag",days.length?dateLabel(days.at(-1)):"–")+detail("Beste Leseserie",fmt(streak)+" Tage");
 const lengthBins=[{label:"Unter 10.000",min:0,max:10000},{label:"10.000–49.999",min:10000,max:50000},{label:"50.000–99.999",min:50000,max:100000},{label:"Ab 100.000",min:100000,max:Infinity}].map(bin=>({label:bin.label,value:list.filter(r=>r.words>=bin.min&&r.words<bin.max).length}));
 $("reading-lengths").innerHTML=wrappedBars(lengthBins,{kind:"reading",suffix:"Einträge"});
 const finished=m.finished,rereads=m.rereads;
 $("reading-length-details").innerHTML=detail("Alle Leseeinträge",fmt(list.length))+detail("Beendete Fics",fmt(finished))+detail("Davon Re-Reads",fmt(rereads))+detail("Wortziel",fmt(goal)+" Wörter")+detail(m.words>=goal?"Ziel übertroffen":"Noch bis zum Ziel",fmt(Math.abs(goal-m.words))+" Wörter");
 const tropeCounts=new Map();
 for(const record of list)for(const trope of record.tropes||[]){
  const key=trope.toLocaleLowerCase("de-DE"),item=tropeCounts.get(key)||{label:trope,value:0};
  item.value++;
  tropeCounts.set(key,item);
 }
 const topTropes=[...tropeCounts.values()].sort((a,b)=>b.value-a.value||a.label.localeCompare(b.label,"de")).slice(0,6);
 $("trope-rank").innerHTML=topTropes.length?wrappedBars(topTropes,{kind:"reading",suffix:"Einträge"}):empty("Noch keine Tropes ausgewählt","Du kannst sie bei neuen und bestehenden Einträgen ergänzen.");
 ranking(list,"fandom","fandom-rank");ranking(list,"ship","ship-rank");ranking(list,"author","author-rank");
 const rated=list.filter(r=>r.rating!==null),avg=rated.length?decimal(rated.reduce((sum,r)=>sum+r.rating,0)/rated.length):"–";
 $("rating-summary").innerHTML='<div class="rating-average">'+avg+' <span>/ 5</span></div><p class="panel-subtitle">Ø Bewertung · '+fmt(rated.length)+' bewertete Einträge</p>';
 $("rating-breakdown").innerHTML=wrappedBars([5,4,3,2,1].map(rating=>({label:rating+" ★",value:rated.filter(r=>r.rating===rating).length})),{kind:"reading",suffix:"Einträge"});
 const biggest=[...list].sort((a,b)=>b.words-a.words)[0],smallest=[...list].sort((a,b)=>a.words-b.words)[0],bestDay=[...dayWords].sort((a,b)=>b[1]-a[1])[0],fiveStars=list.filter(r=>r.rating===5);
 $("highlights").innerHTML=list.length?detail("Größter Leseeintrag",(biggest.title||"Ohne Titel")+" · "+fmt(biggest.words)+" Wörter")+detail("Kleinster Leseeintrag",(smallest.title||"Ohne Titel")+" · "+fmt(smallest.words)+" Wörter")+detail("Wortreichster Lesetag",bestDay?dateLabel(bestDay[0])+" · "+fmt(bestDay[1])+" Wörter":"–")+detail("Stärkster Monat",topMonth>=0?fullMonths[topMonth]+" · "+fmt(months[topMonth])+" Wörter":"–")+detail("5-Sterne-Einträge",fmt(fiveStars.length)):empty("Noch keine Highlights","Deine Highlights entstehen mit jedem Eintrag.");
 $("five-star-fics").innerHTML=fiveStars.length?newest(fiveStars).map(r=>recordMarkup(r)).join(""):empty("Noch keine 5-Sterne-Einträge","Bewerte deine liebsten Fics.");
}
function render(){
 const list=annual(),m=metrics(list),goal=getGoal(),pct=Math.round(m.words/goal*100);
 $("words").textContent=fmt(m.words);$("finished").textContent=fmt(m.finished);$("books").textContent=decimal(m.words/80000);$("days").textContent=fmt(m.days);$("word-caption").textContent="im Jahr "+selectedYear;
 $("goal-pct").textContent=fmt(pct)+"%";$("goal-detail").textContent=fmt(m.words)+" von "+fmt(goal)+" Wörtern";$("goal-bar").style.width=Math.min(100,pct)+"%";document.querySelector(".progress").setAttribute("aria-valuenow",Math.min(100,pct));
 $("chart-year").textContent=selectedYear;const max=Math.max(...m.months,1);
 $("chart").innerHTML=m.months.map((n,i)=>'<div class="month" title="'+fullMonths[i]+': '+fmt(n)+' Wörter"><div class="track"><div class="bar '+(!n?"empty":"")+'" style="height:'+Math.max(n/max*100,n?3:0)+'%" aria-label="'+fullMonths[i]+': '+fmt(n)+' Wörter"></div></div><span>'+names[i]+'</span></div>').join("");
 $("best-month").textContent=m.words?"Stärkster Monat: "+fullMonths[m.topMonth]+" · "+fmt(m.months[m.topMonth]):"Noch keine Lesemonate erfasst."; $("daily-avg").textContent=m.days?fmt(Math.round(m.words/m.days))+" Ø Wörter / Lesetag":"";
 $("recent").innerHTML=list.length?newest(list).slice(0,4).map(r=>recordMarkup(r)).join(""):empty("Dein Lesetagebuch wartet.","Füge deinen ersten Eintrag hinzu.");
  const query=$("search").value.trim().toLocaleLowerCase("de-DE"),filter=$("filter").value;let shown=newest(list).filter(r=>(!filter||r.status===filter)&&(!query||[r.title,r.fandom,r.ship,r.author,r.notes,...(r.tropes||[])].join(" ").toLocaleLowerCase("de-DE").includes(query))&&(!selectedLibraryTropes.length||selectedLibraryTropes.some(t=>(r.tropes||[]).some(value=>value.toLocaleLowerCase("de-DE")===t.toLocaleLowerCase("de-DE")))));
 if($("sort").value==="longest")shown.sort((a,b)=>b.words-a.words);if($("sort").value==="rating")shown.sort((a,b)=>(b.rating||0)-(a.rating||0));
 $("library-count").textContent=fmt(shown.length)+" von "+fmt(list.length)+" Einträgen";$("all-records").innerHTML=shown.length?shown.map(r=>recordMarkup(r,true)).join(""):empty(list.length?"Keine passenden Einträge":"Noch keine Geschichten erfasst",list.length?"Versuche einen anderen Suchbegriff oder Filter.":"Mit + Eintrag kannst du loslegen.");
  renderWrapped(list,m,goal);
 if(typeof renderWriting==="function")renderWriting();
}
function resetForm(record=null){
 editing=null;$("entry-form").reset();$("date").value=defaultDate();
 $("form-title").textContent="Lesen festhalten";$("edit-context").textContent="";$("edit-context").classList.add("hidden");
 $("save").textContent="Eintrag speichern";$("cancel-edit").classList.add("hidden");
 $("more").open=false;
 fandomPicker.reset(record?.fandom);shipPicker.reset(record?.ship);tropePicker.reset(record?.tropes);
}
function goEntry(record=null){
 quickDraft={fields:Object.fromEntries(new FormData($("entry-form"))),more:$("more").open,fandom:fandomPicker.draft(),ship:shipPicker.draft(),tropes:tropePicker.draft()};
 resetForm(record);$("reading-editor-slot").append($("entry-panel"));editing=record?.id||null;
 if(record){
  for(const [field,key] of Object.entries({"word-input":"words","fic-title":"title","date":"date","end-date":"endDate","format":"format","status":"status","author":"author","url":"url","rating":"rating","notes":"notes"}))$(field).value=record[key]??"";
  $("more").open=!!(record.author||record.rating||record.notes);
  $("form-title").textContent="Eintrag bearbeiten";$("edit-context").textContent="Du bearbeitest: "+(record.title||"Ohne Titel");
  $("edit-context").classList.remove("hidden");$("save").textContent="Änderungen speichern";
 }else $("form-title").textContent="Neuer Leseeintrag";
 $("cancel-edit").textContent=record?"Bearbeiten abbrechen":"Abbrechen";$("cancel-edit").classList.remove("hidden");
 showView("reading-editor");$("word-input").focus({preventScroll:true});
}
function edit(id){const r=state.entries.find(x=>x.id===id);if(r)goEntry(r)}
$("entry-form").addEventListener("submit",async e=>{
 e.preventDefault();const f=Object.fromEntries(new FormData(e.target));f.words=Number(f.words);
 f.tropes=tropePicker.value;f.fandom=fandomPicker.value;f.ship=shipPicker.value;
 if(f.url&&!safeUrl(f.url)){toast("Bitte einen gültigen http(s)-Link eingeben.");return}
 if(f.endDate&&f.endDate<f.date){toast("Das Enddatum darf nicht vor dem Beginn liegen.");return}
 const record=cleanRecord({...f,id:editing||uid()});
 if(!record){toast("Bitte gültige Daten und eine positive ganze Wortanzahl eingeben.");return}
 const customTropes=uniqueNames([...state.customTropes,...tropePicker.additions]);
 if(customTropes.length>50){toast("Du kannst bis zu 50 eigene Tropes speichern.");return}
 state.customTropes=customTropes;
 const additions={customFandoms:fandomPicker.additions,customShips:shipPicker.additions};
 if(editing)state.entries=state.entries.map(r=>r.id===editing?record:r);else state.entries.push(record);
 const ok=await saveState(additions);selectedYear=Number(record.date.slice(0,4));addYears();renderLibraryTropeOptions();
 if(ok){
  updateSuggestions(record,additions);
  if(view==="reading-editor")showView("library",true,true);else resetForm();
  render();toast("Gespeichert! ✦ "+fmt(record.words)+" Wörter");
 }else render();
});
 $("library-trope-search").addEventListener("input",renderLibraryTropeOptions);
$("library-trope-options").addEventListener("change",e=>{const input=e.target.closest('input[type="checkbox"]');if(!input)return;selectedLibraryTropes=[...$("library-trope-options").querySelectorAll('input[type="checkbox"]:checked')].map(option=>option.value);$("library-trope-filter-label").textContent=selectedLibraryTropes.length?(selectedLibraryTropes.length===1?"1 Trope gewählt":selectedLibraryTropes.length+" Tropes gewählt"):"Alle Tropes";render()});
$("library-trope-clear").addEventListener("click",()=>{selectedLibraryTropes=[];$("library-trope-search").value="";renderLibraryTropeOptions();render()});
$("cancel-edit").addEventListener("click",()=>showView("library"));
$("editor-back").addEventListener("click",()=>showView("library"));
$("year").addEventListener("change",e=>{selectedYear=Number(e.target.value);if(!editing)$("date").value=defaultDate();render()});
document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>showView(b.dataset.view)));
document.querySelectorAll("[data-goto]").forEach(b=>b.addEventListener("click",()=>showView(b.dataset.goto)));
document.querySelector(".brand").addEventListener("click",e=>{e.preventDefault();showView("overview")});
$("new-entry").addEventListener("click",()=>goEntry());
$("all-records").addEventListener("click",async e=>{const b=e.target.closest("button");if(!b)return;if(b.dataset.edit)edit(b.dataset.edit);if(b.dataset.delete&&confirm("Diesen Leseeintrag wirklich löschen?")){state.entries=state.entries.filter(r=>r.id!==b.dataset.delete);const ok=await saveState();render();if(ok)toast("Eintrag gelöscht.")}});
for(const id of ["search","filter","sort"])$(id).addEventListener(id==="search"?"input":"change",render);
$("theme").addEventListener("click",()=>{state.theme=state.theme==="dark"?"light":"dark";applyTheme();saveState()});
function openSettings(){ $("goal-input").value=getGoal();$("settings-dialog").showModal()}
for(const id of ["settings","footer-backup","goal-edit"])$(id).addEventListener("click",openSettings);
document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",()=>$(b.dataset.close).close()));
$("goal-form").addEventListener("submit",async e=>{e.preventDefault();const n=Number($("goal-input").value);if(!Number.isSafeInteger(n)||n<1||n>1000000000)return;state.goals[selectedYear]=n;const ok=await saveState();render();$("settings-dialog").close();if(ok)toast("Leseziel gespeichert.")});
function download(content,name,type){const blob=new Blob([content],{type});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000)}
$("json-export").addEventListener("click",()=>download(JSON.stringify({version:1,exportedAt:new Date().toISOString(),...state,...suggestions,writing:typeof writingBackup==="function"?writingBackup():undefined},null,2),"Juu-journal-backup-"+today()+".json","application/json"));
const csvCell=v=>{let s=String(v??"");if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
$("csv-export").addEventListener("click",()=>{const cols=["Datum","Enddatum","Titel","Autor","Wörter","Status","Format","Fandom","Ship","Tropes","Bewertung","Link","Notiz"];const rows=newest(annual()).map(r=>[r.date,r.endDate,r.title,r.author,r.words,statusNames[r.status],formatNames[r.format],r.fandom,r.ship,(r.tropes||[]).join(", "),r.rating,r.url,r.notes]);download("\ufeff"+[cols,...rows].map(row=>row.map(csvCell).join(";")).join("\r\n"),"Juu-Leseliste-"+selectedYear+".csv","text/csv;charset=utf-8")});
$("import-button").addEventListener("click",()=>$("import-file").click());
$("import-file").addEventListener("change",async e=>{const file=e.target.files[0];if(!file)return;try{
 if(file.size>30000000)throw Error("Datei zu groß");const x=JSON.parse(await file.text());
 if(x.version!==1||!Array.isArray(x.entries))throw Error("Ungültiges Format");
 const imported=x.entries.map(cleanRecord);if(imported.some(r=>!r))throw Error("Ungültige Einträge");
 const writingImport=typeof parseWritingBackup==="function"?parseWritingBackup(x.writing):null;
 if(!confirm("Backup mit "+imported.length+" Lese- und "+(writingImport?.entries.length||0)+" Schreibeinträgen importieren? Vorhandene Einträge bleiben erhalten; identische IDs werden übersprungen."))return;
 if(!(await readingQueue)||!(await writingQueue))throw Error("Bitte sichere zunächst ungespeicherte Daten und lade die Seite neu.");
 const response=await fetch("/api/backup/import",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(x)});
 if(!response.ok)throw Error("Import fehlgeschlagen.");const result=await response.json();
 alert(result.reading+" Lese- und "+result.writing+" Schreibeinträge importiert.");location.reload();
 }catch(error){alert(error.message||"Backup konnte nicht gelesen werden.")}finally{e.target.value=""}});
$("copy-wrap").addEventListener("click",async()=>{const m=metrics(annual());const summary="Juu’s Reading & Writing Wrapped "+selectedYear+"\n"+fmt(m.words)+" Wörter gelesen\n"+fmt(m.finished)+" Fics beendet (inkl. Re-Reads)\n"+decimal(m.words/80000)+" Buchäquivalente (à 80.000 Wörter)\n"+fmt(m.days)+" Lesetage"+(typeof writingSummary==="function"?writingSummary():"");try{await navigator.clipboard.writeText(summary);toast("Jahresrückblick kopiert!")}catch{prompt("Jahresrückblick zum Kopieren:",summary)}});
applyTheme();addYears();resetForm();renderLibraryTropeOptions();render();if(!storageHealthy)toast("Lokaler Speicher konnte nicht gelesen werden. Bitte prüfe die Browser-Einstellungen.");
