(() => {
  const panel=document.querySelector('#credit-panel'), get=id=>panel.querySelector('#'+id);
  const key='budget-credit-plan-v1';
  const money=n=>n.toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2})+' ₽';
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const monthName=m=>new Intl.DateTimeFormat('ru',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m+'-01T00:00:00Z'));
  let plan,month,homeMonth,visible=[];
  const byId=id=>document.getElementById(id);
  const today=new Date();
  const currentMonth=today.getFullYear()+'-'+String(today.getMonth()+1).padStart(2,'0');
  function load(){const raw=localStorage.getItem(key);plan=raw?CreditPlan.validate(JSON.parse(raw)):null;}
  let homeDate,homeRun;
  function cashBreakdown(run,date){
    const index=run.months.findIndex(m=>m.m===date.slice(0,7));
    const line=(label,amount)=>'<div class="cash-line"><span>'+label+'</span><b>'+money(amount)+'</b></div>';
    function monthLines(ledger,until){
      const events=ledger.events.filter(e=>e.date<=until);
      const groups=new Map();
      for(const e of events){
        const label=e.sign>0?'Поступления':e.id.startsWith('due:')?'Обязательные платежи по кредитам':e.id.startsWith('extra:')?'Досрочные платежи':'Прочие расходы';
        if(!groups.has(label))groups.set(label,[]);
        groups.get(label).push(e);
      }
      let html=line('На начало месяца',ledger.startCash);
      for(const [label,rows] of groups){
        const total=rows.reduce((sum,e)=>sum+e.sign*e.amount,0);
        html+='<details><summary>'+label+' · '+money(total)+'</summary>'+rows.map(e=>
          line(dateLabel(e.date)+' · '+esc(e.label)+' · '+(e.actual===null?'план':'факт'),e.sign*e.amount)).join('')+'</details>';
      }
      if(!events.length)html+='<p>С начала месяца по выбранную дату операций нет.</p>';
      return html+line('Остаток на '+dateLabel(until),events.at(-1)?.cash??ledger.startCash);
    }
    const previous=run.months[index-1];
    let html=monthLines(run.months[index],date);
    if(previous){
      const last=new Date(Date.UTC(+previous.m.slice(0,4),+previous.m.slice(5),0)).toISOString().slice(0,10);
      html+='<details><summary>Откуда остаток на начало месяца · '+monthName(previous.m)+'</summary>'+monthLines(previous,last)+'</details>';
    }
    return html+'<p>Расчёт включает только операции кредитного плана. Для каждой операции берётся введённый факт или, пока его нет, сумма по плану.</p>';
  }
  function homeBalance(){
    const snapshot=CreditPlan.balanceAt(homeRun,homeDate,byId('ch-group').value);
    const boxes=[['Основной долг',snapshot.debt,'На начало месяца '+money(snapshot.start)+' · уменьшился на '+money(snapshot.principal)],
      ['Осталось выплатить',snapshot.future,'Включая проценты '+money(snapshot.futureInterest)],
      ['Деньги по плану',snapshot.cash,'По операциям кредитного плана на '+dateLabel(homeDate)]];
    byId('ch-balance').innerHTML=boxes.map(([k,v,n])=>'<div><small>'+k+'</small><b>'+money(v)+'</b><small>'+n+'</small></div>').join('');
    byId('ch-cash-detail').innerHTML=cashBreakdown(homeRun,homeDate);
    const ledger=homeRun.months.find(m=>m.m===homeMonth);
    const dates=[...new Set([homeMonth+'-01',...ledger.events.map(e=>e.date),byId('ch-date').max])].sort();
    byId('ch-days').innerHTML=dates.map(d=>'<button type="button" data-day="'+d+'" aria-label="Остатки на '+dateLabel(d)+'" aria-pressed="'+(homeDate===d)+'">'+d.slice(-2)+'.'+d.slice(5,7)+'</button>').join('');
    const next=snapshot.nextPayment;
    byId('ch-next-due').textContent=next?'Дальше по плану: '+dateLabel(next.date)+' · '+next.label+' · '+money(next.amount):'Все платежи по выбранным кредитам завершены.';
  }
  byId('ch-days').onclick=e=>{
    if(!e.target.dataset.day)return;homeDate=e.target.dataset.day;byId('ch-date').value=homeDate;homeBalance();
  };
  byId('ch-date').onchange=e=>{if(e.target.value && e.target.validity.valid){homeDate=e.target.value;homeBalance();}};
  byId('ch-group').onchange=homeBalance;
  byId('ch-setup').onclick=()=>byId('dr-credit').click();
  function home(result){
    const run=plan?(result??CreditPlan.simulate(plan,plan.config.strategy,bonusAnnualTax)):null;
    const records=monthRecords(), options=new Set(run?.months.map(v=>v.m)??[]);
    const now=new Date(),anchor=/^20/.test(activeMonth)?new Date(activeMonth+'-15T12:00:00'):now;
    for(const date of [now,anchor])for(let n=-12;n<=24;n++)options.add(calendarKey(new Date(date.getFullYear(),date.getMonth()+n,1)));
    for(const key of records.keys())options.add(key);
    const selector=byId('ch-month');
    selector.replaceChildren(...[...options].sort().map(key=>new Option(key.startsWith('record:')?records.get(key).title:monthName(key),key)));
    selector.value=activeMonth;
    homeMonth=activeMonth;homeRun=run;
    const ledger=run?.months.find(m=>m.m===homeMonth);
    byId('ch-content').hidden=!ledger;byId('ch-empty').hidden=!!ledger;byId('ch-setup').hidden=!!plan;
    byId('ch-empty-message').textContent=plan?'За этот месяц нет кредитного графика. Записи бюджета приведены ниже.':'Подключите план для расчёта кредитов. Доходы и расходы месяца доступны ниже.';
    if(!ledger)return;
    const last=new Date(Date.UTC(+homeMonth.slice(0,4),+homeMonth.slice(5),0)).toISOString().slice(0,10);
    if(!homeDate?.startsWith(homeMonth))homeDate=homeMonth===currentMonth?homeMonth+'-'+String(today.getDate()).padStart(2,'0'):last;
    const picker=byId('ch-date');picker.min=homeMonth+'-01';picker.max=last;picker.value=homeDate;
    homeBalance();
    const pays=ledger.events.filter(e=>e.id.startsWith('salary:') || (e.sign>0 && /зарплат/i.test(e.label)));
    const dues=ledger.events.filter(e=>e.id.startsWith('due:'));
    const sum=(rows,field)=>rows.reduce((s,e)=>s+e[field],0);
    const notes=loanComments(homeMonth);
    function lines(rows,isDue){return rows.map(e=>'<li><span>'+e.date.slice(-2)+' · '+esc([e.label,eventComment(e,notes)].filter(Boolean).join(' · '))+(e.actual===null?'':e.actual===0?' · пропуск':e.actual<e.planned?' · частично':' · факт')+'</span><b>'+money(isDue?e.planned:e.amount)+'</b></li>').join('');}
    byId('ch-net').textContent=money(sum(pays,'amount'));byId('ch-pays').innerHTML=lines(pays,false);
    byId('ch-total').textContent=money(sum(dues,'planned'));byId('ch-dues').innerHTML=lines(dues,true);
    byId('ch-extra').textContent='Досрочно за месяц '+money(sum(ledger.events.filter(e=>e.id.startsWith('extra:')),'amount'));
  }
  byId('ch-month').onchange=e=>selectBudgetMonth(e.target.value);
  for(const [id,delta] of [['ch-prev',-1],['ch-next',1]])byId(id).onclick=()=>{
    const el=byId('ch-month'),next=el.options[el.selectedIndex+delta];if(next)selectBudgetMonth(next.value);
  };
  byId('ch-open').onclick=()=>{month=homeMonth;asOf=homeDate;scope=byId('ch-group').value;openPlan(false);};
  // Calendar rows carry stable event IDs. Older ordinary budget entries stay untouched.
  const isPlanEvent=e=>e.loan || e.id.startsWith('salary:') || e.id.startsWith('bonus:');
  // Legacy budget rows identify a loan by name; planned repayments have a stable loan ID.
  function loanComments(monthKey){
    const comments=new Map(), byEvent=new Map();
    if(!plan)return {comments,byEvent};
    const names=new Map();
    for(const l of plan.loans)for(const name of new Set([l.name,l.name.replace(/^Образовательный /,'Кредит ')])){
      names.set(name,names.has(name)?null:l.id);
    }
    const records=[...monthRecords()].filter(([k])=>/^20/.test(k) && k<=monthKey).sort(([a],[b])=>a.localeCompare(b));
    for(const [k,mo] of records)for(const p of mo.periods)for(const row of p.expenses){
      const id=row.planEvent?row.planEvent.split(':')[1]:names.get(row.name.trim());
      if(!id || isCalendarComment(row))continue;
      if(k===monthKey && row.planEvent)byEvent.set(row.planEvent,row.comment??'');
      if(/гашен|кредиты/i.test(row.comment||''))comments.set(id,row.comment);
    }
    return {comments,byEvent};
  }
  function isCalendarComment(row){
    if(!row.planEvent || row.planInfo!==undefined)return false;
    const date=row.planEvent.split(':').at(-1).split('-').reverse().join('.');
    return row.comment===date || row.comment===date+' · пропущено';
  }
  function eventComment(e,notes){
    return notes.byEvent.get(e.id)??notes.comments.get(e.loan)??'';
  }
  function rowFor(e,old,notes){
    const row=old??{id:nid(),recurring:true};
    row.planEvent=e.id;
    row.name=e.loan && !e.label.startsWith('Кредит')?'Кредит · '+e.label:e.label;
    const info=e.date.split('-').reverse().join('.')+(e.actual===0?' · пропущено':'');
    if(e.loan){
      if(!old || isCalendarComment(row))row.comment=eventComment(e,notes);
      row.planInfo=info;
    }else row.comment=info;
    row.amount=e.actual===null?e.planned:Math.max(e.planned,e.actual);
    row.done=e.actual!==null && e.actual>=row.amount;
    row.paid=e.actual!==null && !row.done?e.actual:0;
    return row;
  }
  function applyLedger(mo,ledger,fresh,changedId){
    const planned=ledger.events.filter(isPlanEvent),notes=loanComments(ledger.m);
    for(const [index,period] of mo.periods.entries())for(const kind of ['incomes','expenses']){
      const rows=period[kind],events=planned.filter(e=>(e.sign>0)===(kind==='incomes') && (+e.date.slice(-2)<20?0:1)===index);
      const matching=new Map(events.map(e=>[e.id,e]));
      const loanNames=new Set(plan.loans.flatMap(l=>[l.name,l.name.replace(/^Образовательный /,'Кредит ')]));
      period[kind]=rows.filter(item=>{
        if(fresh)return !item.planEvent && !(kind==='incomes'?/^зарплата(?:$| на руки$| \d)/i.test(item.name):loanNames.has(item.name.trim()));
        if(!item.planEvent)return true;
        const event=matching.get(item.planEvent);matching.delete(item.planEvent);
        if(item.planEvent!==changedId && (item.done || item.paid))return true;
        if(!event)return false;
        rowFor(event,item,notes);return true;
      });
      for(const event of matching.values())period[kind].push(rowFor(event,null,notes));
    }
  }
  function updateMonths(from,changedId){
    if(!plan)return;
    const run=CreditPlan.simulate(plan,plan.config.strategy,bonusAnnualTax);
    let changed=false;
    for(const mo of state.months){
      if(!mo.planMonth || mo.planMonth<from)continue;
      const ledger=run.months.find(m=>m.m===mo.planMonth);
      if(!ledger)continue;
      const before=JSON.stringify(mo.periods);
      applyLedger(mo,ledger,false,changedId);changed ||= before!==JSON.stringify(mo.periods);
    }
    if(changed){renderAll();saveNow();}
  }
  window.creditBudget={
    refresh:()=>home(),
    restoreComments(mo){
      if(!plan || !mo.planMonth)return;
      const notes=loanComments(mo.planMonth);
      for(const p of mo.periods)for(const row of p.expenses){
        if(!isCalendarComment(row))continue;
        row.planInfo=row.comment;
        row.comment=notes.comments.get(row.planEvent.split(':')[1])??'';
      }
    },
    prepare(mo,m){
      if(!plan || mo.periods.length!==2)return;
      if(m<plan.config.start)return;
      const ledger=CreditPlan.simulate(plan,plan.config.strategy,bonusAnnualTax).months.find(v=>v.m===m);
      if(!ledger)return;
      mo.planMonth=m;mo.title=MONTH_NAMES[+m.slice(5)-1]+' '+m.slice(0,4);
      applyLedger(mo,ledger,true);
    },
    record(item){
      if(!plan || !item.planEvent)return;
      const id=item.planEvent,value=item.done || item.paid?itemPaid(item):null;
      if((plan.facts[id]??null)===value)return;
      const candidate=JSON.parse(JSON.stringify(plan));
      if(value===null)delete candidate.facts[id];else candidate.facts[id]=value;
      save(candidate);commitMonthEdit();const date=id.split(':').at(-1);updateMonths(date.slice(0,7),id);home();
    }
  };
  const salaryForm=byId('salary-form'),salaryDialog=byId('salary-dialog');
  function salaryValue(){
    const c=plan.config,from=salaryForm.elements.from.value;
    const active=Object.keys(c.salaries??{}).sort().filter(m=>m<=from).at(-1);
    salaryForm.elements.gross.value=active?c.salaries[active]:c.gross;
  }
  byId('dr-salary').onclick=()=>{
    if(!plan){byId('dr-credit').click();message('Импортируйте кредитный план, чтобы настроить оклад.');return;}
    closeDrawer();const c=plan.config;
    salaryForm.elements.from.min=currentMonth<c.start?c.start:currentMonth;salaryForm.elements.from.value=salaryForm.elements.from.min;
    salaryValue();byId('salary-status').textContent='';
    byId('salary-log').textContent=Object.entries(c.salaries??{}).sort().map(([m,v])=>monthName(m)+' · '+money(v)).join(' / ');
    salaryDialog.showModal();
  };
  salaryForm.elements.from.onchange=salaryValue;
  byId('salary-cancel').onclick=()=>salaryDialog.close();
  salaryForm.onsubmit=e=>{
    e.preventDefault();
    try{
      const candidate=JSON.parse(JSON.stringify(plan)), from=salaryForm.elements.from.value;
      candidate.config.salaries={...candidate.config.salaries,[from]:salaryForm.elements.gross.valueAsNumber};
      save(candidate);updateMonths(from);selectBudgetMonth(from);render();salaryDialog.close();
    }catch(err){byId('salary-status').textContent=err.message;}
  };
  function message(s){get('cp-status').textContent=s;}
  function save(candidate,replace=false){
    CreditPlan.validate(candidate);
    localStorage.setItem(key,JSON.stringify(candidate));plan=candidate;planSync.saveLocal(candidate,replace);
  }
  function setMode(settings){
    panel.dataset.mode=settings?'settings':'calendar';
    get('cp-title').textContent=settings?'Настройки кредитного плана':'Календарь погашения';
    get('cp-mode').textContent=settings?'Открыть календарь':'Настройки плана';
    get('cp-sync-settings').open=settings;
  }
  get('cp-mode').onclick=()=>setMode(panel.dataset.mode!=='settings');
  function openPlan(settings){
    closeDrawer();month=activeMonth;panel.showModal();
    try{
      load();
      render();
      setMode(settings||!plan);
      if(settings && plan)get('cp-settings').parentElement.open=true;
    }catch{message('Не удалось прочитать локальный план. Импортируйте его сохранённую копию.');}
  };
  byId('dr-credit').onclick=()=>openPlan(true);
  get('cp-close').onclick=()=>panel.close();
  get('cp-file').onchange=async e=>{
    const f=e.target.files[0];if(!f)return;
    try{
      const candidate=CreditPlan.validate(JSON.parse(await f.text()));
      if(plan && !confirm('Заменить текущий кредитный план вместе с его отметками факта?'))return;
      save(candidate,true);preview=null;renderAll();month=activeMonth;render();message('План сохранён на этом устройстве.');
    }catch(err){message('Импорт не выполнен. '+err.message);}
    finally{e.target.value='';}
  };
  get('cp-export').onclick=()=>{
    const s=JSON.stringify(plan,null,2),name='credit-plan.local.json';
    if(window.Android?.saveFile){window.Android.saveFile(name,s);return;}
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([s],{type:'application/json'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  const labels={cash:'На руках на начало плана, ₽',share:'Доля выплаты 5-го, %',raisePct:'Прогноз повышения, %',extra:'Досрочно ежемесячно, ₽',roll:'От высвобожденных платежей, %',bonus:'Прогноз премии на руки, ₽',bonusDate:'Дата премии'};
  let view,asOf,scope='ordinary';
  const dateLabel=d=>d.split('-').reverse().join('.');
  function refreshOverview(){
    const snapshot=CreditPlan.balanceAt(view,asOf,scope);
    const fmtDate=dateLabel(asOf);
    get('cp-asof-label').textContent='Основной долг по плану на '+fmtDate;
    get('cp-debt').textContent=money(snapshot.debt);
    get('cp-movement').textContent='На начало месяца '+money(snapshot.start)+' · погашено основного долга '+money(snapshot.principal);
    const opening=view.loans.filter(l=>snapshot.loans.has(l.id)).reduce((s,l)=>s+l.opening,0);
    const progress=opening?Math.max(0,Math.min(100,(opening-snapshot.debt)*100/opening)):100;
    get('cp-progress').style.width=progress+'%';
    const cards=[
      ['Осталось выплатить по плану',snapshot.future,'Основной долг и будущие выплаты процентов'],
      ['Из них проценты',snapshot.futureInterest,'До закрытия выбранных кредитов'],
      ['Деньги на конец дня',snapshot.cash,'По всем доходам и расходам плана'],
      ['Уплачено процентов с начала месяца',snapshot.interest,'По выбранным кредитам с учётом плана и факта']
    ];
    get('cp-totals').innerHTML=cards.map(([label,value,note])=>'<div><small>'+label+'</small><b>'+money(value)+'</b><small>'+note+'</small></div>').join('');
    get('cp-cash-detail').innerHTML=cashBreakdown(view,asOf);
    const next=snapshot.nextPayment;
    get('cp-upcoming').textContent=next?'Следующий платёж: '+dateLabel(next.date)+' · '+next.label+' · '+money(next.amount):'Впереди платежей по выбранным кредитам нет.';
    const endYear=Math.max(2027,Number(month.slice(0,4)));
    get('cp-trend').innerHTML=view.months.filter(m=>m.m>=month && m.m<=endYear+'-12').map(m=>{
      const end=m.balances.filter(b=>snapshot.loans.has(b.id)).reduce((s,b)=>s+b.balance,0);
      const width=opening?Math.min(100,100*end/opening):0;
      return '<button type="button" data-month="'+m.m+'"><span>'+monthName(m.m)+'</span><b>'+money(end)+'</b><i style="width:'+width+'%"></i></button>';
    }).join('');
    get('cp-calendar-note').textContent='Все операции за месяц. Строка «После платежа» показывает основной долг по выбранной группе.';
    for(const row of get('cp-list').querySelectorAll('article')){
      const e=visible[Number(row.dataset.index)];
      row.classList.toggle('cp-day-end',e.date===asOf && visible[Number(row.dataset.index)+1]?.date!==asOf);
      const note=row.querySelector('.cp-after');
      if(note)note.textContent=snapshot.after.has(e.id)?'После платежа: '+money(snapshot.after.get(e.id)):'';
    }
  }
  get('cp-asof').onchange=e=>{
    if(!e.target.value || !e.target.validity.valid)return;
    asOf=e.target.value;refreshOverview();
  };
  get('cp-scope').onchange=e=>{scope=e.target.value;refreshOverview();};
  get('cp-trend').onclick=e=>{
    const button=e.target.closest('button[data-month]');if(!button)return;
    month=button.dataset.month;selectBudgetMonth(month);asOf=null;render();
  };
  function render(){
    get('cp-body').hidden=!plan;get('cp-export').hidden=!plan;
    if(!plan)return;
    const c=plan.config, sim=s=>CreditPlan.simulate(plan,s,bonusAnnualTax);
    const results={release:sim('release'),rate:sim('rate')},selected=results[c.strategy];
    home(selected);
    get('cp-mode').hidden=!selected.months.some(v=>v.m===activeMonth);
    month=selected.months.some(v=>v.m===month)?month:c.start;
    const ledger=selected.months.find(v=>v.m===month)||selected.months[0];visible=ledger.events;
    get('cp-period').textContent=monthName(ledger.m);get('cp-strategy').value=c.strategy;
    view=selected;
    const last=new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).toISOString().slice(0,10);
    if(!asOf || !asOf.startsWith(month))asOf=month===currentMonth?month+'-'+String(today.getDate()).padStart(2,'0'):last;
    const picker=get('cp-asof');picker.min=month+'-01';picker.max=last;picker.value=asOf;
    const groups=[['ordinary','Обычные кредиты'],['education','Образовательные'],['all','Все кредиты'],...selected.loans.map(l=>[l.id,l.name])];
    if(!groups.some(([id])=>id===scope))scope='ordinary';
    get('cp-scope').innerHTML=groups.map(([id,label])=>'<option value="'+esc(id)+'">'+esc(label)+'</option>').join('');
    get('cp-scope').value=scope;
    const notes=loanComments(ledger.m);
    get('cp-list').innerHTML=visible.map((e,i)=>{
      const state=e.actual===null?'План':e.actual===0?'Пропущено':e.actual<e.planned?'Частично':'Факт';
      const detail=e.loan?'Проценты '+money(e.interest)+' · тело '+money(e.principal)+' · долг '+money(e.balance)+(e.arrears?' · недоплата '+money(e.arrears):'')+(e.unapplied?' · сверх долга '+money(e.unapplied):''):e.base!==undefined?'База на руки '+money(e.base):'';
      return '<article data-index="'+i+'"><time>'+e.date.slice(-2)+'.'+e.date.slice(5,7)+'</time><div><strong>'+esc([e.label,eventComment(e,notes)].filter(Boolean).join(' · '))+'</strong><small>'+detail+'</small></div><div class="cp-amt"><b>'+(e.sign>0?'+':'−')+money(e.amount)+'</b><small>'+state+(e.actual!==null?' · план '+money(e.planned):'')+' · деньги '+money(e.cash)+'</small><small class="cp-after"></small></div><details><summary>Ввести факт</summary><form data-i="'+i+'"><label>Факт, ₽ <input name="actual" aria-label="Сумма по факту" type="number" step=".01" min="0" required value="'+(e.actual??e.planned)+'"></label><button>Сохранить</button><button type="button" data-do="full">По плану</button><button type="button" data-do="skip">Пропущено</button><button type="button" data-do="reset">Снять факт</button></form></details></article>';
    }).join('');
    refreshOverview();
    get('cp-release').textContent='Высвобождено в месяц '+money(ledger.released)+' · лимит досрочного на конец месяца '+money(ledger.budget);
    const names={release:'Освободить платёж',rate:'Максимальная ставка'};
    const comparison=get('cp-forecast').checked ? Object.fromEntries(Object.keys(names).map(k=>[k,CreditPlan.simulate(plan,k,bonusAnnualTax,true)])) : results;
    get('cp-comparison').innerHTML=Object.entries(comparison).map(([k,r])=>{
      const ordinary=r.loans.filter(l=>!l.edu).sort((a,b)=>(a.closed||'9999').localeCompare(b.closed||'9999'));
      const interest=r.months.flatMap(v=>v.events).filter(e=>ordinary.some(l=>l.id===e.loan)).reduce((s,e)=>s+e.interest,0);
      return '<section><b>'+names[k]+'</b><p>'+money(interest)+' процентов по обычным кредитам</p><small>'+ordinary.map(l=>esc(l.name)+' · '+(l.closed||'не закрыт')).join('<br>')+'</small></section>';
    }).join('');
    get('cp-loans').innerHTML=selected.loans.map(l=>{
      const s=ledger.balances.find(b=>b.id===l.id);
      return '<li>'+esc(l.name)+' · '+l.rate+'% годовых · '+money(s.balance)+(l.edu?' · только по графику':'')+'</li>';
    }).join('');
    get('cp-fields').innerHTML=Object.entries(labels).map(([k,s])=>'<label>'+s+'<input name="'+k+'" required type="'+(k==='bonusDate'?'date':'number')+'" '+(k==='bonusDate'?'':'step=".01" '+(k==='cash'?'':'min="0"')+(['share','roll'].includes(k)?' max="100"':''))+' value="'+c[k]+'"></label>').join('');
  }
  function edit(fn){
    try{const copy=JSON.parse(JSON.stringify(plan));fn(copy);save(copy);commitMonthEdit();preview=null;renderAll();render();message('Изменения сохранены.');}
    catch(err){message('Не удалось сохранить. '+err.message);}
  }
  function fact(form,action){
    const e=visible[+form.dataset.i];
    edit(p=>{if(action==='reset')delete p.facts[e.id];else p.facts[e.id]=action==='skip'?0:action==='full'?e.planned:form.elements.actual.valueAsNumber;});
    updateMonths(e.date.slice(0,7),e.id);
  }
  get('cp-list').onsubmit=e=>{e.preventDefault();fact(e.target,'save');};
  get('cp-list').onclick=e=>{if(e.target.dataset.do)fact(e.target.form,e.target.dataset.do);};
  get('cp-settings').onsubmit=e=>{e.preventDefault();const form=e.target;edit(p=>{for(const k of Object.keys(labels))p.config[k]=k==='bonusDate'?form.elements[k].value:form.elements[k].valueAsNumber;});updateMonths(currentMonth);};
  get('cp-strategy').onchange=e=>{edit(p=>{p.config.strategy=e.target.value;});updateMonths(currentMonth);};
  get('cp-forecast').onchange=render;
  const planSync=CreditSync.connect({
    getPlan:()=>plan,
    accept(candidate){localStorage.setItem(key,JSON.stringify(candidate));plan=candidate;preview=null;renderAll();updateMonths(currentMonth);if(panel.open)render();},
    status(text,conflict=false){byId('ch-sync-state').textContent=text;get('cp-sync-off').hidden=!planSync.enabled();get('cp-sync-state').textContent=text;get('cp-conflict').hidden=!conflict;}
  });
  get('cp-sync').onclick=()=>planSync.enable();
  get('cp-sync-off').onclick=()=>planSync.pause();
  get('cp-conflict').onclick=e=>{if(e.target.dataset.choice)planSync.enable(e.target.dataset.choice);};
  try{load();preview=null;renderAll();}catch(err){message(err.message);}
  window.addEventListener('storage',e=>{if(e.key===key){load();commitMonthEdit();preview=null;renderAll();if(panel.open)render();}});
})();
