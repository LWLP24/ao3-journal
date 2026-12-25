"use strict";
// Separate storage preserves the existing reading journal, including older backups.
const WRITING_STORE="juu-writing-journal-v1";
let writingState={entries:window.initialJournal.writing.entries,goals:window.initialJournal.writing.goals},writingEditing=null,writingStorageHealthy=true;
let writingRevision=window.initialJournal.writing.revision,writingQueue=Promise.resolve(true),writingBlocked=false;
let writingQuickDraft=null;
const writingStatusNames={active:"In Arbeit",finished:"Abgeschlossen"};
function validWritingRecord(r){
 if(!r||typeof r!=="object"||!validDate(r.date)||!Number.isSafeInteger(r.words)||r.words<1||r.words>1000000000)return null;
 if(r.endDate!=null&&r.endDate!==""&&(!validDate(r.endDate)||r.endDate<r.date))return null;
 if(r.status!=null&&r.status!==""&&!Object.hasOwn(writingStatusNames,r.status))return null;
 return {id:clean(r.id,150)||uid(),date:r.date,words:r.words,...(r.endDate?{endDate:r.endDate}:{}),...(r.status?{status:r.status}:{}),project:clean(r.project,300),fandom:clean(r.fandom,160),chapter:clean(r.chapter,160),notes:clean(r.notes,3000)};
}
function writingCleanGoals(goals){const safe={};if(goals&&typeof goals==="object")for(const [year,n] of Object.entries(goals))if(/^\d{4}$/.test(year)&&Number.isSafeInteger(n)&&n>=1&&n<=1000000000)safe[year]=n;return safe}
function parseWritingBackup(x){
 if(x===undefined)return null; // Existing reading-only backups remain compatible.
 if(!x||!Array.isArray(x.entries))throw Error("Ungültige Schreibeinträge");
 const entries=x.entries.map(validWritingRecord);if(entries.some(r=>!r))throw Error("Ungültige Schreibeinträge");
 return {entries,goals:writingCleanGoals(x.goals)};
}
function saveWriting(additions={}){
 const snapshot=structuredClone({...writingState,...additions});
 writingQueue=writingQueue.then(async()=>{
  if(writingBlocked)return false;
  try{
   const response=await fetch("/api/journal/writing",{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify({...snapshot,revision:writingRevision})});
   if(!response.ok)throw Error(response.status===409?"Schreibdaten wurden auf einem anderen Gerät geändert. Sichere bei Bedarf ein JSON-Backup und lade die Seite neu.":"Speichern fehlgeschlagen. Sichere deine Daten als JSON und lade die Seite neu.");
   writingRevision=(await response.json()).revision;writingStorageHealthy=true;return true;
  }catch(error){writingBlocked=true;writingStorageHealthy=false;alert(error.message);return false}
 });
 return writingQueue;
}
function writingBackup(){return writingState}
function mergeWritingBackup(x){
 const ids=new Set(writingState.entries.map(r=>r.id));let count=0;
 for(const r of x.entries)if(!ids.has(r.id)){writingState.entries.push(r);ids.add(r.id);count++}
 for(const [year,n] of Object.entries(x.goals))if(writingState.goals[year]===undefined)writingState.goals[year]=n;
 return {count,ok:saveWriting()};
}
function writingYears(){const years=new Set();for(const r of writingState.entries){for(let year=Number(r.date.slice(0,4));year<=Number((r.endDate||r.date).slice(0,4));year++)years.add(year)}return [...years]}
function writingAnnual(){return writingState.entries.filter(r=>Number(r.date.slice(0,4))<=selectedYear&&Number((r.endDate||r.date).slice(0,4))>=selectedYear)}
function writingWrappedAnnual(){return writingState.entries.filter(r=>Number((r.endDate||r.date).slice(0,4))===selectedYear)}
function writingGoal(){return writingState.goals[selectedYear]||100000}
function writingSummary(){const m=calculateWrappedWritingMetrics(writingWrappedAnnual(),selectedYear);return "\n"+fmt(Math.round(m.words))+" Wörter selbst geschrieben\n"+fmt(m.days)+" Kalendertage im erfassten Zeitraum\n"+fmt(m.entries)+" Schreibsessions"}
function writingRow(r){return '<article class="record"><div class="record-main"><div class="record-title">'+(r.status?'<span class="status-dot status-'+(r.status==="finished"?"finished":"active")+'" aria-hidden="true"></span>':"")+'<span>'+esc(r.project||"Ohne Projekt")+'</span></div><div class="record-meta">'+esc([dateRange(r),writingStatusNames[r.status],r.fandom,r.chapter].filter(Boolean).join(" · "))+'</div>'+(r.notes?'<p class="record-notes">'+esc(r.notes)+'</p>':"")+'</div><div class="record-count">'+fmt(r.words)+'<div class="record-meta">Wörter</div></div><div class="record-actions"><button class="mini" data-writing-edit="'+esc(r.id)+'">Bearbeiten</button><button class="mini del" data-writing-delete="'+esc(r.id)+'">Löschen</button></div></article>'}
function renderWriting(){
 const list=writingAnnual(),m=calculateWritingMetrics(list,selectedYear),goal=writingGoal(),pct=m.words/goal*100;
 $("overview-written").textContent=fmt(Math.round(m.words));$("written").textContent=fmt(Math.round(m.words));$("writing-year-caption").textContent="im Jahr "+selectedYear;
 $("writing-sessions").textContent=fmt(m.entries);$("writing-days").textContent=fmt(m.days);$("writing-average").textContent=m.days?fmt(Math.round(m.words/m.days)):"0";
 $("writing-goal-pct").textContent=decimal(pct)+"%";$("writing-goal-detail").textContent=fmt(Math.round(m.words))+" von "+fmt(goal)+" Wörtern";$("writing-goal-bar").style.width=Math.min(100,pct)+"%";document.querySelector(".writing-progress").setAttribute("aria-valuenow",Math.min(100,pct).toFixed(1));
 $("writing-chart-year").textContent=selectedYear;const max=Math.max(...m.months,1);
 $("writing-chart").innerHTML=m.months.map((n,i)=>'<div class="month" title="'+fullMonths[i]+': '+fmt(Math.round(n))+' Wörter"><div class="track"><div class="bar '+(!n?"empty":"")+'" style="height:'+Math.max(n/max*100,n?3:0)+'%" aria-label="'+fullMonths[i]+': '+fmt(Math.round(n))+' Wörter"></div></div><span>'+names[i]+'</span></div>').join("");
 $("writing-best-month").textContent=m.words?"Stärkster Monat: "+fullMonths[m.topMonth]+" · "+fmt(Math.round(m.months[m.topMonth])):"Noch keine Schreibmonate erfasst.";$("writing-best-day").textContent=m.words?"Höchster Tageswert (gleichmäßig verteilt): "+fmt(Math.round(m.bestDay))+" Wörter":"";
 $("writing-projects").innerHTML=m.projects.length?m.projects.slice(0,10).map(p=>'<div><div class="rankrow"><span>'+esc(p.name)+'</span><strong>'+fmt(Math.round(p.words))+' Wörter</strong></div><div class="ranktrack"><div class="rankbar" style="width:'+Math.round(p.words/m.projects[0].words*100)+'%"></div></div></div>').join(""):empty("Noch keine Projekte","Gib deinen Geschichten beim Eintragen einen Titel.");
 const opts=[...new Set(writingState.entries.map(r=>r.project).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"de"));$("writing-project-options").innerHTML=opts.map(s=>'<option value="'+esc(s)+'"></option>').join("");
 const q=$("writing-search").value.trim().toLocaleLowerCase("de-DE");const shown=[...list].sort((a,b)=>b.date.localeCompare(a.date)||writingState.entries.indexOf(b)-writingState.entries.indexOf(a)).filter(r=>!q||[r.project,r.fandom,r.chapter,r.notes].join(" ").toLocaleLowerCase("de-DE").includes(q));
 $("writing-count").textContent=fmt(shown.length)+" von "+fmt(list.length)+" Einträgen";$("writing-records").innerHTML=shown.length?shown.map(writingRow).join(""):empty(list.length?"Keine passenden Einträge":"Noch keine Schreibsessions",list.length?"Versuche einen anderen Suchbegriff.":"Dein erster Eintrag wartet auf dich.");
  const wrappedEntries=writingWrappedAnnual(),wrapped=calculateWrappedWritingMetrics(wrappedEntries,selectedYear),wrappedGoal=writingGoal(),wrappedPct=wrapped.words/wrappedGoal*100;
  $("wrap-written").textContent=fmt(Math.round(wrapped.words));
  $("writing-wrap-stats").innerHTML=wrappedStat("Schreibziel",decimal(wrappedPct)+" %",fmt(wrappedGoal)+" Wörter Ziel")+wrappedStat("Schreibsessions",fmt(wrapped.entries))+wrappedStat("Ø je Session",wrapped.entries?fmt(Math.round(wrapped.words/wrapped.entries)):"0","Wörter")+wrappedStat("Projekte",fmt(wrapped.projects.length),"mit Titel");
  $("writing-wrap-months").innerHTML=wrappedBars(wrapped.months.map((value,index)=>({label:fullMonths[index],value:Math.round(value)})),{kind:"writing"});
  $("writing-wrap-projects").innerHTML=wrapped.projects.length?wrapped.projects.slice(0,10).map(p=>'<div><div class="rankrow"><span>'+esc(p.name)+'</span><strong>'+fmt(Math.round(p.words))+' Wörter</strong></div><div class="ranktrack"><div class="rankbar" style="width:'+Math.round(p.words/wrapped.projects[0].words*100)+'%"></div></div></div>').join(""):empty("Noch keine Projekte","Gib deinen Geschichten beim Eintragen einen Titel.");
  const strongest=wrapped.words?fullMonths[wrapped.topMonth]+" · "+fmt(Math.round(wrapped.months[wrapped.topMonth]))+" Wörter":"–",largest=[...wrappedEntries].sort((a,b)=>b.words-a.words)[0];
  $("writing-wrap-details").innerHTML=detail("Erfasste Kalendertage",fmt(wrapped.days))+detail("Ø Wörter pro erfasstem Tag",wrapped.days?fmt(Math.round(wrapped.words/wrapped.days)):"–")+detail("Aktive Schreibmonate",fmt(wrapped.months.filter(value=>value>0).length))+detail("Stärkster Monat",strongest)+detail("Größte Session",largest?(largest.project||"Ohne Projekttitel")+" · "+fmt(largest.words)+" Wörter":"–")+detail("Meiste Wörter an einem einzelnen erfassten Tag",wrapped.bestDay?fmt(Math.round(wrapped.bestDay))+" Wörter":"–")+detail("Noch bis zum Schreibziel",wrapped.words>=wrappedGoal?"Ziel erreicht":fmt(Math.round(wrappedGoal-wrapped.words))+" Wörter");
}
function resetWritingForm(record=null){
 writingEditing=null;$("writing-form").reset();$("writing-date").value=defaultDate();
 $("writing-form-title").textContent="Schreiben festhalten";$("writing-edit-context").textContent="";
 $("writing-edit-context").classList.add("hidden");$("writing-save").textContent="Schreibsession speichern";
 $("writing-cancel").classList.add("hidden");$("writing-more").open=false;
 writingFandomPicker.reset(record?.fandom);
}
function restoreWritingDraft(){
 $("writing-quick-slot").append($("writing-entry-panel"));resetWritingForm();
 if(writingQuickDraft){
  for(const [key,value] of Object.entries(writingQuickDraft.fields)){const field=$("writing-form").elements.namedItem(key);if(field)field.value=value}
  $("writing-more").open=writingQuickDraft.more;
  writingFandomPicker.reset(null,writingQuickDraft.fandom);writingQuickDraft=null;
 }
}
function openWritingEntry(r=null){
 writingQuickDraft={fields:Object.fromEntries(new FormData($("writing-form"))),more:$("writing-more").open,fandom:writingFandomPicker.draft()};
 resetWritingForm(r);$("writing-editor-slot").append($("writing-entry-panel"));writingEditing=r?.id||null;
 if(r){
  for(const [field,key] of Object.entries({"written-input":"words","writing-project":"project","writing-date":"date","writing-end-date":"endDate","writing-status":"status","writing-chapter":"chapter","writing-notes":"notes"}))$(field).value=r[key]??"";
  $("writing-more").open=!!(r.chapter||r.notes);
  $("writing-form-title").textContent="Schreibsession bearbeiten";$("writing-edit-context").textContent="Du bearbeitest: "+(r.project||"Ohne Projekt");
  $("writing-edit-context").classList.remove("hidden");$("writing-save").textContent="Änderungen speichern";
 }else $("writing-form-title").textContent="Neue Schreibsession";
 $("writing-cancel").textContent=r?"Bearbeiten abbrechen":"Abbrechen";$("writing-cancel").classList.remove("hidden");
 showView("writing-editor");$("written-input").focus({preventScroll:true});
}
function editWriting(id){const r=writingState.entries.find(x=>x.id===id);if(r)openWritingEntry(r)}
$("writing-form").addEventListener("submit",async e=>{
 e.preventDefault();const f=Object.fromEntries(new FormData(e.target));f.words=Number(f.words);f.fandom=writingFandomPicker.value;
 if(f.endDate&&f.endDate<f.date){toast("Das Enddatum darf nicht vor dem Beginn liegen.");return}
 const r=validWritingRecord({...f,id:writingEditing||uid()});
 if(!r){toast("Bitte gültige Daten und eine positive ganze Wortanzahl eingeben.");return}
 if(writingEditing)writingState.entries=writingState.entries.map(x=>x.id===writingEditing?r:x);else writingState.entries.push(r);
 const additions={customFandoms:writingFandomPicker.additions};
 const ok=await saveWriting(additions);selectedYear=Number(r.date.slice(0,4));addYears();
 if(ok){
  updateSuggestions(r,additions);
  if(view==="writing-editor")showView("writing",true,true);else resetWritingForm();
  if(!editing)$("date").value=defaultDate();render();toast("Gespeichert! ✎ "+fmt(r.words)+" neue Wörter");
 }else render();
});
$("writing-cancel").addEventListener("click",()=>showView("writing"));
$("writing-editor-back").addEventListener("click",()=>showView("writing"));
$("writing-new-entry").addEventListener("click",()=>openWritingEntry());
$("year").addEventListener("change",()=>{if(!writingEditing)$("writing-date").value=defaultDate()});
$("writing-search").addEventListener("input",renderWriting);
$("writing-records").addEventListener("click",async e=>{const b=e.target.closest("button");if(!b)return;if(b.dataset.writingEdit)editWriting(b.dataset.writingEdit);if(b.dataset.writingDelete&&confirm("Diesen Schreibeintrag wirklich löschen?")){writingState.entries=writingState.entries.filter(r=>r.id!==b.dataset.writingDelete);if(writingEditing===b.dataset.writingDelete)resetWritingForm();const ok=await saveWriting();render();if(ok)toast("Schreibeintrag gelöscht.")}});
$("writing-goal-edit").addEventListener("click",()=>{$("writing-goal-input").value=writingGoal();$("writing-goal-dialog").showModal()});
$("writing-goal-form").addEventListener("submit",async e=>{e.preventDefault();const n=Number($("writing-goal-input").value);if(!Number.isSafeInteger(n)||n<1||n>1000000000)return;writingState.goals[selectedYear]=n;const ok=await saveWriting();renderWriting();$("writing-goal-dialog").close();if(ok)toast("Schreibziel gespeichert.")});
$("writing-csv-export").addEventListener("click",()=>{const cols=["Datum","Enddatum","Projekt","Status","Geschriebene Wörter","Fandom","Kapitel / Szene","Notiz"];const rows=[...writingAnnual()].sort((a,b)=>b.date.localeCompare(a.date)).map(r=>[r.date,r.endDate,r.project,writingStatusNames[r.status],r.words,r.fandom,r.chapter,r.notes]);download("\ufeff"+[cols,...rows].map(row=>row.map(csvCell).join(";")).join("\r\n"),"Juu-Schreibtagebuch-"+selectedYear+".csv","text/csv;charset=utf-8")});
addYears();resetWritingForm();renderWriting();if(!writingStorageHealthy)toast("Schreibspeicher konnte nicht gelesen werden. Bitte prüfe die Browser-Einstellungen.");
