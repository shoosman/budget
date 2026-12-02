(() => {
  const panel=document.querySelector('#credit-panel'), get=id=>panel.querySelector('#'+id);
  const key='budget-credit-plan-v1';
  const money=n=>n.toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2})+' ₽';
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const monthName=m=>new Intl.DateTimeFormat('ru',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m+'-01T00:00:00Z'));
  let plan,month,homeMonth,visible=[];
  const byId=id=>document.getElementById(id);
  let today=new Date(),currentMonth=calendarKey(today);
  function load(){const raw=localStorage.getItem(key);plan=raw?CreditPlan.validate(JSON.parse(raw)):null;}
  let homeDate,homeRun;
  function cashBreakdown(run,date){
    const index=run.months.findIndex(m=>m.m===date.slice(0,7));
    const line=(label,amount)=>'<div class="cash-line"><span>'+label+'</span><b>'+money(amount)+'</b></div>';
    function monthLines(ledger,until){
      const events=ledger.events.filter(e=>e.date<=until);
      const groups=new Map();
      for(const e of events){
        if(e.savings!==undefined)continue;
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
      if(until===lastDay(ledger.m)){
        const transfer=events.find(e=>e.savings!==undefined);
        html+=line('Осталось до перевода в накопления',ledger.cashBeforeDeposit);
        if(transfer)html+=line(transfer.actual===null?'Пополнение по плану':'Переведено по факту',transfer.amount)+line('После перевода',ledger.cash);
        return html;
      }
      return html+line('Остаток на '+dateLabel(until),events.at(-1)?.cash??ledger.startCash);
    }
    const previous=run.months[index-1];
    let html=monthLines(run.months[index],date);
    if(previous && run.months[index].startCash<0){
      const last=new Date(Date.UTC(+previous.m.slice(0,4),+previous.m.slice(5),0)).toISOString().slice(0,10);
      html+='<details><summary>Откуда остаток на начало месяца · '+monthName(previous.m)+'</summary>'+monthLines(previous,last)+'</details>';
    }
    return html+'<p>Расчёт включает только операции кредитного плана. Для каждой операции берётся введённый факт или, пока его нет, сумма по плану.</p>';
  }
  const lastDay=m=>new Date(Date.UTC(+m.slice(0,4),+m.slice(5),0)).toISOString().slice(0,10);
  const dayBefore=d=>new Date(Date.parse(d+'T00:00:00Z')-86400000).toISOString().slice(0,10);
  const shortDate=d=>new Intl.DateTimeFormat('ru',{day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'));
  const isSalary=e=>e.id.startsWith('salary:') || (e.sign>0 && /зарплат/i.test(e.label));
  let chosenDate=null, homeEvents=[], lastPayment=null;
  function homeBalance(){
    const snapshot=CreditPlan.balanceAt(homeRun,homeDate,'all');
    byId('ch-cash').textContent=money(snapshot.available);
    byId('ch-cash-note').textContent=homeDate===lastDay(homeDate.slice(0,7))?'После всех платежей, до перевода в накопления':'На расходы по кредитному плану';
    byId('ch-savings-label').textContent='Накоплено по плану на '+shortDate(homeDate);
    byId('ch-savings').textContent=money(snapshot.savings);
    const selectedMonth=homeRun.months.find(m=>m.m===homeMonth);
    const hasFact=selectedMonth.actualDeposit!==null;
    byId('ch-deposit').textContent=(hasFact?'По факту':'По плану')+' на '+shortDate(lastDay(homeMonth))+' · '+money(selectedMonth.deposit);
    byId('ch-deposit-edit').textContent=hasFact?'Изменить факт':'Внести факт';
    byId('ch-deposit-edit').disabled=false;
    const diff=selectedMonth.cash;
    byId('ch-deposit-diff').textContent=!hasFact?'':diff>0?'Вне накоплений за месяц '+money(diff):diff<0?'Дефицит после перевода '+money(-diff):'Весь остаток переведён';
    byId('ch-cash').classList.toggle('negative',snapshot.available<0);
    byId('ch-cash-detail').innerHTML=cashBreakdown(homeRun,homeDate);
    const ledger=homeRun.months.find(m=>m.m===homeDate.slice(0,7));
    const picker=byId('ch-date');
    const dates=[...new Set([ledger.m+'-01',...ledger.events.map(e=>e.date),lastDay(ledger.m),homeDate])].filter(d=>d>=picker.min && d<=picker.max).sort();
    byId('ch-days').innerHTML=dates.map(d=>'<button type="button" data-day="'+d+'" aria-label="Остатки на '+dateLabel(d)+'" aria-pressed="'+(homeDate===d)+'">'+d.slice(-2)+'.'+d.slice(5,7)+'</button>').join('');
  }
  const depositDialog=byId('deposit-dialog'),depositInput=byId('deposit-amount');
  byId('ch-deposit-edit').onclick=()=>{
    const ledger=homeRun.months.find(m=>m.m===homeMonth);
    depositDialog.dataset.date=lastDay(homeMonth);
    byId('deposit-plan').textContent=monthName(homeMonth)+' · по плану '+money(ledger.plannedDeposit);
    depositInput.value=ledger.deposit;
    byId('deposit-reset').hidden=ledger.actualDeposit===null;
    byId('deposit-status').textContent='';
    depositDialog.showModal();depositInput.focus();depositInput.select();
  };
  function saveDeposit(value){
    const date=depositDialog.dataset.date;
    try{setFact({id:'savings:'+date,date},value);depositDialog.close();}
    catch(err){byId('deposit-status').textContent='Не удалось сохранить. '+err.message;}
  }
  byId('deposit-form').onsubmit=e=>{e.preventDefault();saveDeposit(depositInput.valueAsNumber);};
  byId('deposit-reset').onclick=()=>saveDeposit(null);
  byId('deposit-cancel').onclick=()=>depositDialog.close();
  function showDay(date){
    chosenDate=date;home(homeRun);
  }
  byId('ch-days').onclick=e=>{if(e.target.dataset.day)showDay(e.target.dataset.day);};
  byId('ch-date').onchange=e=>{if(e.target.value && e.target.validity.valid)showDay(e.target.value);};
  byId('ch-default').onclick=()=>showDay(null);
  byId('ch-group').onchange=()=>home(homeRun);
  function paymentRow(e,notes,locked){
    const note=eventComment(e,notes),status=e.actual===null?'По плану':e.actual===0?'Пропущено':e.actual<e.planned?'Внесено '+money(e.actual)+' · осталось '+money(e.planned-e.actual):'Оплачено '+money(e.actual);
    const full=e.actual===null || e.actual<e.planned;
    const edit=locked?'':(full?'<button type="button" class="ch-paid" data-action="full">Оплачено</button>':'')+
      '<details><summary>Изменить платёж</summary><form><label>Внесено всего, ₽ <input name="actual" type="number" step=".01" min="0" required value="'+(e.actual??e.planned)+'"></label><button>Сохранить</button><button type="button" data-action="skip">Пропустить</button>'+(e.actual!==null?'<button type="button" data-action="reset">Снять отметку</button>':'')+'</form></details>';
    const title=e.dueDate && e.label==='Кредит · '+shortDate(e.dueDate)?'Разовый кредит':e.label;
    const bank=e.dueDate?'По графику '+shortDate(e.dueDate):shortDate(e.date);
    return '<div class="ch-payment" data-event="'+esc(e.id)+'"><div><strong>'+esc(title)+'</strong><small>'+esc([bank,note,status].filter(Boolean).join(' · '))+'</small></div><b>'+money(e.planned)+'</b>'+edit+'</div>';
  }
  function showPayments(ledger,next){
    const notes=loanComments(homeMonth),nextNotes=next?loanComments(next.m):notes;
    const earlyNext=next?.events.filter(e=>e.dueDate && e.dueDate<next.m+'-05')??[];
    homeEvents=[...ledger.events.filter(e=>e.loan),...earlyNext];
    const noteFor=e=>e.date.slice(0,7)===homeMonth?notes:nextNotes;
    const list=byId('ch-dues'),locked=!!document.querySelector('#months .month.readonly');
    const opened=new Set(list.dataset.month===homeMonth?[...list.querySelectorAll('details[data-period][open]')].map(el=>el.dataset.period):[]);
    const details=(key,label,events)=>events.length?'<details class="ch-more" data-period="'+key+'"'+(opened.has(key)?' open':'')+'><summary>'+label+' ('+events.length+')</summary>'+
      events.map(e=>paymentRow(e,noteFor(e),locked)).join('')+'</details>':'';
    const fifth=homeMonth+'-05',twentieth=homeMonth+'-20';
    const periods=[homeEvents.filter(e=>e.dueDate>=fifth && e.dueDate<twentieth),homeEvents.filter(e=>e.dueDate>=twentieth)];
    const headings=['Гашен','Кредиты','Без пометки'];
    const education=new Set(plan.loans.filter(l=>l.edu).map(l=>l.id));
    const totals=periods.map(events=>{
      const sums=[0,0,0];
      for(const e of events){
        const note=eventComment(e,noteFor(e));
        const account=education.has(e.loan)?1:/гашен/i.test(note)?0:/кредиты/i.test(note)?1:2;
        sums[account]+=Math.max(0,Math.round(e.planned*100)-Math.round((e.actual??0)*100));
      }
      return sums;
    });
    let rows='';
    function tableRow(label,values){
      return '<tr><th scope="row">'+label+'</th>'+values.map(v=>'<td>'+money(v/100)+'</td>').join('')+'</tr>';
    }
    headings.forEach((name,i)=>{if(i<2 || totals.some(sum=>sum[i]))rows+=tableRow(name,totals.map(sum=>sum[i]));});
    const rest=ledger.events.filter(e=>e.loan && (!e.dueDate || e.dueDate<fifth));
    list.dataset.month=homeMonth;
    list.innerHTML='<table class="ch-transfers" aria-labelledby="ch-due-title"><thead><tr><th scope="col">Счёт</th><th scope="col">'+shortDate(fifth)+'</th><th scope="col">'+shortDate(twentieth)+'</th></tr></thead><tbody>'+rows+'</tbody><tfoot>'+
      tableRow('Всего',totals.map(sum=>sum.reduce((a,b)=>a+b,0)))+'</tfoot></table>'+
      details('05','Платежи с зарплаты '+shortDate(fifth),periods[0])+details('20','Платежи с зарплаты '+shortDate(twentieth),periods[1])+details('other','Остальные платежи месяца',rest);
    if(lastPayment && (lastPayment.month!==homeMonth || (plan.facts[lastPayment.id]??null)!==lastPayment.value))lastPayment=null;
    byId('ch-feedback').querySelector('span').textContent=lastPayment?.message??'';
    byId('ch-undo').hidden=!lastPayment;
  }
  byId('ch-setup').onclick=()=>byId('dr-credit').click();
  function home(result){
    const run=plan?(result??CreditPlan.simulate(plan,plan.config.strategy,bonusAnnualTax)):null;
    const records=monthRecords(), options=new Set(run?.months.map(v=>v.m)??[]);
    const now=new Date();today=now;currentMonth=calendarKey(now);
    const anchor=/^20/.test(activeMonth)?new Date(activeMonth+'-15T12:00:00'):now;
    for(const date of [now,anchor])for(let n=-12;n<=24;n++)options.add(calendarKey(new Date(date.getFullYear(),date.getMonth()+n,1)));
    for(const key of records.keys())options.add(key);
    const selector=byId('ch-month');
    selector.replaceChildren(...[...options].sort().map(key=>new Option(key.startsWith('record:')?records.get(key).title:monthName(key),key)));
    selector.value=activeMonth;
    if(homeMonth!==activeMonth){chosenDate=null;lastPayment=null;}
    homeMonth=activeMonth;homeRun=run;
    if(calendar.open)renderCalendar(run);
    const ledger=run?.months.find(m=>m.m===homeMonth);
    byId('ch-content').hidden=!ledger;byId('ch-empty').hidden=!!ledger;byId('ch-setup').hidden=!!plan;
    byId('ch-empty-message').textContent=plan?'За этот месяц нет кредитного графика. Записи бюджета приведены ниже.':'Подключите план для расчёта кредитов. Доходы и расходы месяца доступны ниже.';
    if(!ledger)return;
    const last=lastDay(homeMonth),todayKey=currentMonth+'-'+String(today.getDate()).padStart(2,'0');
    const next=run.months[run.months.indexOf(ledger)+1];
    const payday=homeMonth===currentMonth && [...ledger.events,...(next?.events??[])].find(e=>e.date>todayKey && isSalary(e) && e.amount>0);
    const until=payday?dayBefore(payday.date):last;
    homeDate=chosenDate??until;
    const picker=byId('ch-date');picker.min=homeMonth+'-01';picker.max=until>last?until:last;picker.value=homeDate;
    byId('ch-cash-title').textContent=!chosenDate && payday?'Останется до зарплаты '+shortDate(payday.date):'Прогноз на '+shortDate(homeDate);
    homeBalance();
    const pays=ledger.events.filter(isSalary);
    byId('ch-net').textContent=money(pays.reduce((s,e)=>s+e.amount,0));
    byId('ch-pays').innerHTML=pays.map(e=>'<li><span>'+shortDate(e.date)+(e.actual===null?' · план':' · факт')+'</span><b>'+money(e.amount)+'</b></li>').join('');
    showPayments(ledger,next);
    const end=CreditPlan.balanceAt(run,last,byId('ch-group').value);
    byId('ch-balance').innerHTML=[['На начало',end.start],['На конец',end.debt],['Уменьшение',end.principal]].map(([k,v])=>'<div><small>'+k+'</small><b>'+money(v)+'</b></div>').join('');
    byId('ch-extra').textContent='Досрочно за месяц '+money(ledger.events.filter(e=>e.id.startsWith('extra:')).reduce((n,e)=>n+e.amount,0));
  }
  const monthNav=byId('ch-month').parentElement,monthHeader=monthNav.parentElement;
  const phoneLayout=window.matchMedia('(max-width:640px)');
  function positionMonthNav(){
    if(phoneLayout.matches)byId('hide-done').before(monthNav);
    else monthHeader.append(monthNav);
  }
  positionMonthNav();
  phoneLayout.addEventListener('change',positionMonthNav);
  byId('ch-month').onchange=e=>selectBudgetMonth(e.target.value);
  for(const [id,delta] of [['ch-prev',-1],['ch-next',1]])byId(id).onclick=()=>{
    const el=byId('ch-month'),next=el.options[el.selectedIndex+delta];if(next)selectBudgetMonth(next.value);
  };
  byId('ch-open').onclick=()=>{asOf=homeDate.startsWith(homeMonth)?homeDate:lastDay(homeMonth);scope=byId('ch-group').value;openPlan(false);};
  byId('ch-trend').onclick=()=>{byId('ch-open').click();get('cp-outlook').open=true;get('cp-outlook').scrollIntoView({block:'start'});};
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
    const row=old??{id:nid(),recurring:!e.finalOnly};
    row.planEvent=e.id;
    row.name=e.loan && !e.label.startsWith('Кредит')?'Кредит · '+e.label:e.label;
    const info=e.date.split('-').reverse().join('.')+(e.dueDate && e.date!==e.dueDate?' · по графику '+shortDate(e.dueDate):'')+(e.actual===0?' · пропущено':'');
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
  function applyOneOffs(mo,ledger){
    if(mo.periods.length!==2)return;
    const notes=loanComments(ledger.m);
    for(const e of ledger.events.filter(e=>e.finalOnly)){
      const rows=mo.periods[Number(+e.date.slice(-2)>=20)].expenses;
      const existing=mo.periods.flatMap(p=>p.expenses).find(r=>r.planEvent===e.id);
      if(existing)rowFor(e,existing,notes);
      else rows.push(rowFor(e,null,notes));
    }
  }
  function updateMonths(from,changedId){
    if(!plan)return;
    const run=CreditPlan.simulate(plan,plan.config.strategy,bonusAnnualTax);
    let changed=false;
    for(const [m,mo] of monthRecords()){
      if(m<from || (!mo.planMonth && !plan.oneOffs))continue;
      const ledger=run.months.find(period=>period.m===m);
      if(!ledger)continue;
      const before=JSON.stringify(mo.periods);
      if(mo.planMonth)applyLedger(mo,ledger,false,changedId);else applyOneOffs(mo,ledger);
      changed ||= before!==JSON.stringify(mo.periods);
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
      if(m<plan.config.start && !plan.oneOffs)return;
      const ledger=CreditPlan.simulate(plan,plan.config.strategy,bonusAnnualTax).months.find(v=>v.m===m);
      if(!ledger)return;
      if(m<plan.config.start){applyOneOffs(mo,ledger);return;}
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
  function salaryLog(){
    const entries=Object.entries(plan.config.salaries??{}).sort();
    byId('salary-log').innerHTML=entries.length?'<h3>Сохранённые изменения</h3>'+entries.map(([m,v])=>
      '<div><span>'+monthName(m)+' · '+money(v)+'</span>'+(m>=salaryForm.elements.from.min?'<button type="button" data-from="'+m+'" aria-label="Отменить изменение за '+monthName(m)+'">Отменить</button>':'')+'</div>').join(''):'';
  }
  byId('dr-salary').onclick=()=>{
    if(!plan){byId('dr-credit').click();message('Импортируйте кредитный план, чтобы настроить оклад.');return;}
    closeDrawer();const c=plan.config;
    salaryForm.elements.from.min=currentMonth<c.start?c.start:currentMonth;
    salaryForm.elements.from.value=activeMonth>=salaryForm.elements.from.min && /^20\d\d-\d\d$/.test(activeMonth)?activeMonth:salaryForm.elements.from.min;
    salaryValue();salaryLog();byId('salary-status').textContent='';byId('salary-result').hidden=true;
    salaryDialog.showModal();
  };
  salaryForm.elements.from.onchange=salaryValue;
  salaryForm.oninput=()=>{byId('salary-result').hidden=true;byId('salary-status').textContent='';};
  byId('salary-cancel').onclick=()=>salaryDialog.close();
  function salaryCandidate(){
    const candidate=JSON.parse(JSON.stringify(plan));
    candidate.config.salaries={...candidate.config.salaries,[salaryForm.elements.from.value]:salaryForm.elements.gross.valueAsNumber};
    return CreditPlan.validate(candidate);
  }
  byId('salary-try').onclick=()=>{
    if(!salaryForm.reportValidity())return;
    try{
      const from=salaryForm.elements.from.value;
      const metrics=p=>{
        const run=CreditPlan.simulate(p,p.config.strategy,bonusAnnualTax);
        const period=run.months.find(m=>m.m===from);
        const extra=period?.events.filter(e=>e.id.startsWith('extra:')).reduce((n,e)=>n+e.amount,0)??0;
        const loans=run.loans.filter(l=>!l.edu),last=loans.map(l=>l.closed).sort().at(-1);
        return [money(extra),money(period?.ordinary??0),loans.length && loans.every(l=>l.closed)?dateLabel(last):'—'];
      };
      const before=metrics(plan),after=metrics(salaryCandidate()),box=byId('salary-result');
      box.innerHTML='<strong>Прогноз · '+monthName(from)+'</strong><table><thead><tr><th></th><th>Сейчас</th><th>С новым окладом</th></tr></thead><tbody>'+
        ['Досрочно за месяц','Остаток обычных кредитов','Закрытие обычных кредитов'].map((label,i)=>'<tr><th scope="row">'+label+'</th><td>'+before[i]+'</td><td>'+after[i]+'</td></tr>').join('')+'</tbody></table>';
      box.hidden=false;
    }catch(err){byId('salary-status').textContent=err.message;}
  };
  function applySalary(candidate,from){
    save(candidate);updateMonths(from);selectBudgetMonth(from);render();
  }
  byId('salary-log').onclick=e=>{
    const from=e.target.dataset.from;
    if(!from || from<salaryForm.elements.from.min || !Object.hasOwn(plan.config.salaries??{},from))return;
    try{
      const candidate=JSON.parse(JSON.stringify(plan));delete candidate.config.salaries[from];
      applySalary(candidate,from);salaryForm.elements.from.value=from;salaryValue();salaryLog();byId('salary-result').hidden=true;
      byId('salary-status').textContent='Изменение отменено. Оклад с этого месяца — '+money(salaryForm.elements.gross.valueAsNumber)+'.';
    }catch(err){byId('salary-status').textContent=err.message;}
  };
  salaryForm.onsubmit=e=>{
    e.preventDefault();
    try{applySalary(salaryCandidate(),salaryForm.elements.from.value);salaryDialog.close();}
    catch(err){byId('salary-status').textContent=err.message;}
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
    get('cp-sync-label').textContent=planSync.enabled()?'· включена':'· выключена';
  }
  get('cp-mode').onclick=()=>setMode(panel.dataset.mode!=='settings');
  function openPlan(settings,selectedMonth=activeMonth){
    closeDrawer();month=selectedMonth;panel.showModal();
    try{
      load();
      render();
      setMode(settings||!plan);
    }catch{message('Не удалось прочитать локальный план. Импортируйте его сохранённую копию.');}
  };
  const calendar=byId('loan-calendar'),yearSelect=byId('lc-year'),yearList=byId('lc-years');
  const showEducation=byId('lc-education');
  const monthLabel=new Intl.DateTimeFormat('ru',{month:'long',timeZone:'UTC'});
  function renderCalendar(run){
    byId('lc-content').hidden=!run;byId('lc-empty').hidden=!!run;
    if(!run)return;
    const years=new Map(),headers=['По графику','Досрочно','Всего за месяц','Остаток долга'];
    const loans=run.loans.filter(l=>showEducation.checked || !l.edu);
    const loanIds=new Set(loans.map(l=>l.id));
    yearSelect.disabled=!loans.length;
    if(!loans.length){
      yearSelect.replaceChildren();
      yearList.innerHTML='<p class="lc-no-loans">Нет кредитов для отображения.</p>';
      return;
    }
    const last=loans.every(l=>l.closed)?loans.map(l=>l.closed.slice(0,7)).sort().at(-1):run.months.at(-1).m;
    for(const period of run.months){
      if(period.m>last)break;
      const year=period.m.slice(0,4);
      if(!years.has(year))years.set(year,[]);
      let due=0,extra=0;
      for(const e of period.events){
        if(!loanIds.has(e.loan))continue;
        if(e.dueDate)due+=Math.round(e.amount*100);else extra+=Math.round(e.amount*100);
      }
      const debt=period.balances.filter(b=>loanIds.has(b.id)).reduce((sum,b)=>sum+Math.round(b.balance*100),0);
      const amounts=[due,extra,due+extra,debt],label=monthLabel.format(new Date(period.m+'-01T00:00:00Z'));
      years.get(year).push('<tr><th scope="row"><button type="button" data-month="'+period.m+'" aria-label="Платежи за '+label+' '+year+'">'+label+'</button></th>'+
        amounts.map((n,i)=>'<td data-label="'+headers[i]+'">'+money(n/100)+'</td>').join('')+'</tr>');
    }
    const selected=yearSelect.value,scroll=yearList.scrollTop;
    yearSelect.replaceChildren(...[...years.keys()].map(year=>new Option(year,year)));
    if(years.has(selected))yearSelect.value=selected;
    yearList.innerHTML=[...years].map(([year,rows])=>'<section><h3 id="lc-y'+year+'">'+year+'</h3><table aria-labelledby="lc-y'+year+'"><thead><tr>'+
      ['Месяц',...headers].map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></section>').join('');
    yearList.scrollTop=scroll;
  }
  function jumpToYear(){
    const heading=byId('lc-y'+yearSelect.value);
    if(heading)yearList.scrollTop+=heading.getBoundingClientRect().top-yearList.getBoundingClientRect().top-yearList.clientTop;
  }
  yearSelect.onchange=jumpToYear;
  showEducation.onchange=()=>renderCalendar(homeRun);
  yearList.addEventListener('scroll',()=>{
    const top=yearList.getBoundingClientRect().top+yearList.clientTop+1;
    for(const heading of yearList.querySelectorAll('h3')){
      if(heading.getBoundingClientRect().top>top)break;
      yearSelect.value=heading.textContent;
    }
  },{passive:true});
  byId('dr-loan-calendar').onclick=()=>{
    closeDrawer();renderCalendar(homeRun);calendar.showModal();
    const year=activeMonth.slice(0,4);
    if(byId('lc-y'+year))yearSelect.value=year;
    jumpToYear();
  };
  byId('lc-setup').onclick=()=>{calendar.close();openPlan(true);};
  yearList.onclick=e=>{
    const button=e.target.closest('button[data-month]');
    if(!button)return;
    const key=button.dataset.month;asOf=lastDay(key);scope=showEducation.checked?'all':'ordinary';
    openPlan(false,key);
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
      [asOf===lastDay(month)?'Остаток до перевода в накопления':'На расходы на конец дня',snapshot.available,'После операций кредитного плана'],
      ['Накопительный счёт',snapshot.savings,'По плану на '+fmtDate],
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
    get('cp-calendar-note').textContent='Все операции за месяц. Деньги на платежи с 5-го по 19-е учтены 5-го. Основной долг и проценты рассчитаны по датам банковского графика.';
    for(const row of get('cp-list').querySelectorAll('article')){
      const e=visible[Number(row.dataset.index)];
      row.classList.toggle('cp-day-end',e.date===asOf && visible[Number(row.dataset.index)+1]?.date!==asOf);
      const note=row.querySelector('.cp-after');
      if(note){
        const groupLabel={all:'Общий долг',ordinary:'Долг по обычным кредитам',education:'Долг по образовательным кредитам'}[scope];
        note.textContent=groupLabel && snapshot.after.has(e.id)?groupLabel+' на '+shortDate(e.dueDate??e.date)+' · '+money(snapshot.after.get(e.id)):'';
      }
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
      const day=i===0 || visible[i-1].date!==e.date?'<h4 class="cp-date"><time datetime="'+e.date+'">'+shortDate(e.date)+'</time></h4>':'';
      const saving=e.savings!==undefined, note=eventComment(e,notes);
      const pieces=[];
      if(e.loan){
        pieces.push(['Проценты',e.interest],['В погашение долга',e.principal],['Долг по кредиту',e.balance]);
        if(e.arrears)pieces.push(['Недоплата',e.arrears]);
        if(e.unapplied)pieces.push(['Сверх долга',e.unapplied]);
      }else if(saving)pieces.push(['На накопительном счёте',e.savings]);
      else if(e.base!==undefined && e.base!==e.amount)pieces.push(['Базовая выплата',e.base]);
      const state=e.actual===null?'По плану':e.actual===0?'Пропущено':e.actual<e.planned?'Частично':'По факту';
      const bank=e.dueDate && e.date!==e.dueDate?'По графику '+shortDate(e.dueDate):'';
      const info=[note,bank,state+(e.actual!==null?' (план '+money(e.planned)+')':'')].filter(Boolean).map(esc).join(' · ');
      const action=saving?'':'<button type="button" class="cp-edit" aria-expanded="false" aria-controls="cp-fact-'+i+'" aria-label="Ввести факт: '+esc(e.label)+'" title="Ввести факт"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5.5 4 4M4 20l4.8-1 12-12a2.8 2.8 0 0 0-4-4l-12 12L4 20Z"/></svg></button>';
      const form=saving?'':'<form hidden id="cp-fact-'+i+'" data-i="'+i+'"><label>Факт, ₽ <input name="actual" aria-label="Сумма по факту" type="number" step=".01" min="0" required value="'+(e.actual??e.planned)+'"></label><button>Сохранить</button><button type="button" data-do="full">По плану</button><button type="button" data-do="skip">Пропущено</button><button type="button" data-do="reset">Снять факт</button></form>';
      return day+'<article data-index="'+i+'"><div class="cp-line"><strong>'+esc(e.label)+'</strong><b class="cp-value'+(e.sign>0?' income':'')+'">'+(e.sign>0?'+':'−')+money(e.amount)+'</b>'+action+'</div><small class="cp-meta">'+info+'</small>'+
        (pieces.length?'<dl class="cp-figures">'+pieces.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+money(v)+'</dd></div>').join('')+'</dl>':'')+
        '<div class="cp-running"><span>На руках после операции <b>'+money(e.cash)+'</b></span><span class="cp-after"></span></div>'+form+'</article>';
    }).join('');
    refreshOverview();
    get('cp-release').textContent='Высвобождено в месяц '+money(ledger.released)+' · лимит досрочного на конец месяца '+money(ledger.budget);
    renderComparison(results);
    get('cp-loans').innerHTML=selected.loans.map(l=>{
      const s=ledger.balances.find(b=>b.id===l.id);
      return '<li><span>'+esc(l.name)+'<small>'+(l.finalOnly?'Последний платёж':l.rate+'% годовых')+(l.edu?' · только по графику':'')+'</small></span><b>'+money(s.balance)+'</b></li>';
    }).join('');
    get('cp-fields').innerHTML=Object.entries(labels).map(([k,s])=>'<label>'+s+'<input name="'+k+'" required type="'+(k==='bonusDate'?'date':'number')+'" '+(k==='bonusDate'?'':'step=".01" '+(k==='cash'?'':'min="0"')+(['share','roll'].includes(k)?' max="100"':''))+' value="'+c[k]+'"></label>').join('');
  }
  function renderComparison(results){
    const forecast=get('cp-forecast').checked;
    const run=k=>!forecast && results?results[k]:CreditPlan.simulate(plan,k,bonusAnnualTax,forecast);
    const release=run('release'),rate=run('rate');
    const loans=release.loans.filter(l=>!l.edu).sort((a,b)=>a.name.localeCompare(b.name,'ru',{numeric:true}));
    const rateById=new Map(rate.loans.map(l=>[l.id,l]));
    const ids=new Set(loans.map(l=>l.id));
    const interest=r=>money(r.months.reduce((sum,m)=>sum+m.events.reduce((v,e)=>v+(ids.has(e.loan)?e.interest:0),0),0));
    const date=l=>l.closed?dateLabel(l.closed):'Не закрыт';
    const table=get('cp-comparison');
    table.tBodies[0].innerHTML=loans.map(l=>'<tr><th scope="row">'+esc(l.name)+'</th><td>'+date(l)+'</td><td>'+date(rateById.get(l.id))+'</td></tr>').join('');
    table.tFoot.innerHTML='<tr><th scope="row">Всего процентов</th><td>'+interest(release)+'</td><td>'+interest(rate)+'</td></tr>';
  }
  function edit(fn){
    try{const copy=JSON.parse(JSON.stringify(plan));fn(copy);save(copy);commitMonthEdit();preview=null;renderAll();render();message('Изменения сохранены.');}
    catch(err){message('Не удалось сохранить. '+err.message);}
  }
  function setFact(event,value){
    const copy=JSON.parse(JSON.stringify(plan));
    if(value===null)delete copy.facts[event.id];else copy.facts[event.id]=value;
    save(copy);
    const m=event.date.slice(0,7);
    if(preview?.mo.planMonth===m){
      const ledger=CreditPlan.simulate(plan,plan.config.strategy,bonusAnnualTax).months.find(period=>period.m===m);
      applyLedger(preview.mo,ledger,false,event.id);
      commitMonthEdit();saveNow();
    }
    preview=null;updateMonths(m,event.id);renderAll();
    if(panel.open)render();
  }
  function fact(form,action){
    const e=visible[+form.dataset.i];
    try{setFact(e,action==='reset'?null:action==='skip'?0:action==='full'?e.planned:form.elements.actual.valueAsNumber);message('Изменения сохранены.');}
    catch(err){message('Не удалось сохранить. '+err.message);}
  }
  function homeFact(target,action){
    const id=target.closest('.ch-payment').dataset.event,event=homeEvents.find(e=>e.id===id);
    const value=action==='reset'?null:action==='full'?event.planned:action==='skip'?0:target.elements.actual.valueAsNumber;
    try{
      setFact(event,value);
      lastPayment={id,month:homeMonth,value,previous:event.actual,date:event.date,message:event.label+' · '+(value===null?'отметка снята':value===0?'пропущено':'внесено '+money(value))};
      home(homeRun);byId('ch-undo').focus({preventScroll:true});
    }catch(err){byId('ch-feedback').querySelector('span').textContent='Не удалось сохранить. '+err.message;}
  }
  byId('ch-dues').onclick=e=>{
    if(e.target.dataset.action){homeFact(e.target,e.target.dataset.action);return;}
    const row=e.target.closest('.ch-payment');
    if(row && e.target.closest('strong,b') && row.querySelector('summary'))row.querySelector('summary').click();
  };
  byId('ch-dues').onsubmit=e=>{e.preventDefault();homeFact(e.target,'save');};
  byId('ch-undo').onclick=()=>{
    const undo=lastPayment;
    if(!undo || (plan.facts[undo.id]??null)!==undo.value)return;
    try{setFact(undo,undo.previous);lastPayment=null;home(homeRun);byId('ch-feedback').querySelector('span').textContent='Возвращена предыдущая отметка.';}
    catch(err){byId('ch-feedback').querySelector('span').textContent=err.message;}
  };
  get('cp-list').onsubmit=e=>{e.preventDefault();fact(e.target,'save');};
  get('cp-list').onclick=e=>{
    const edit=e.target.closest('.cp-edit');
    if(edit){
      const form=byId(edit.getAttribute('aria-controls'));
      form.hidden=!form.hidden;edit.setAttribute('aria-expanded',String(!form.hidden));
      if(!form.hidden)form.elements.actual.focus();
    }else if(e.target.dataset.do)fact(e.target.form,e.target.dataset.do);
  };
  get('cp-once').onsubmit=e=>{
    e.preventDefault();
    const f=e.target.elements, item={name:f.name.value.trim(),date:f.date.value,amount:f.amount.valueAsNumber,principal:f.principal.valueAsNumber};
    if(Object.values(plan.oneOffs??{}).some(v=>v.name===item.name && v.date===item.date && v.amount===item.amount && v.principal===item.principal)){message('Этот платёж уже есть в плане.');return;}
    try{
      const copy=JSON.parse(JSON.stringify(plan));(copy.oneOffs??={})['once-'+crypto.randomUUID()]=item;
      save(copy);commitMonthEdit();preview=null;updateMonths(item.date.slice(0,7));renderAll();render();
      e.target.reset();message('Разовый платёж добавлен.');
    }catch(err){message('Не удалось добавить платёж. '+err.message);}
  };
  get('cp-once').querySelector('button').disabled=false;
  get('cp-settings').onsubmit=e=>{e.preventDefault();const form=e.target;edit(p=>{for(const k of Object.keys(labels))p.config[k]=k==='bonusDate'?form.elements[k].value:form.elements[k].valueAsNumber;});updateMonths(currentMonth);};
  get('cp-strategy').onchange=e=>{edit(p=>{p.config.strategy=e.target.value;});updateMonths(currentMonth);};
  get('cp-forecast').onchange=()=>renderComparison();
  const planSync=CreditSync.connect({
    getPlan:()=>plan,
    accept(candidate){localStorage.setItem(key,JSON.stringify(candidate));plan=candidate;preview=null;renderAll();updateMonths(currentMonth);if(panel.open)render();},
    status(text,conflict=false){
      get('cp-sync-label').textContent=planSync.enabled()?'· включена':'· выключена';
      byId('ch-sync-state').textContent=text;get('cp-sync-off').hidden=!planSync.enabled();get('cp-sync-state').textContent=text;get('cp-conflict').hidden=!conflict;}
  });
  get('cp-sync').onclick=()=>planSync.enable();
  get('cp-sync-off').onclick=()=>planSync.pause();
  get('cp-conflict').onclick=e=>{if(e.target.dataset.choice)planSync.enable(e.target.dataset.choice);};
  try{load();preview=null;renderAll();}catch(err){message(err.message);}
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden && today.toLocaleDateString()!==new Date().toLocaleDateString())home();
  });
  window.addEventListener('storage',e=>{if(e.key===key){load();commitMonthEdit();preview=null;renderAll();if(panel.open)render();}});
})();
