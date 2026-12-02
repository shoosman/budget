(() => {
  const panel=document.querySelector('#credit-panel'), get=id=>panel.querySelector('#'+id);
  const key='budget-credit-plan-v1';
  const money=n=>n.toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2})+' ₽';
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const monthName=m=>new Intl.DateTimeFormat('ru',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m+'-01T00:00:00Z'));
  let plan,month,visible=[];
  function message(s){get('cp-status').textContent=s;}
  function save(candidate){
    CreditPlan.validate(candidate);
    localStorage.setItem(key,JSON.stringify(candidate));plan=candidate;
  }
  document.querySelector('#dr-credit').onclick=()=>{
    closeDrawer();panel.showModal();
    try{
      const data=localStorage.getItem(key);plan=data?CreditPlan.validate(JSON.parse(data)):null;
      render();
    }catch{message('Не удалось прочитать локальный план. Импортируйте его сохранённую копию.');}
  };
  get('cp-close').onclick=()=>panel.close();
  get('cp-file').onchange=async e=>{
    const f=e.target.files[0];if(!f)return;
    try{
      const candidate=CreditPlan.validate(JSON.parse(await f.text()));
      if(plan && !confirm('Заменить текущий кредитный план вместе с его отметками факта?'))return;
      save(candidate);month=plan.config.start;render();message('План сохранён на этом устройстве.');
    }catch(err){message('Импорт не выполнен. '+err.message);}
    finally{e.target.value='';}
  };
  get('cp-export').onclick=()=>{
    const s=JSON.stringify(plan,null,2),name='credit-plan.local.json';
    if(window.Android?.saveFile){window.Android.saveFile(name,s);return;}
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([s],{type:'application/json'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  const labels={cash:'На руках на начало плана, ₽',gross:'Базовый оклад до НДФЛ, ₽',share:'Доля выплаты 5-го, %',raisePct:'Прогноз повышения, %',extra:'Досрочно ежемесячно, ₽',roll:'От высвобожденных платежей, %',bonus:'Прогноз премии на руки, ₽',bonusDate:'Дата премии'};
  function render(){
    get('cp-body').hidden=!plan;get('cp-export').hidden=!plan;
    if(!plan)return;
    const c=plan.config, sim=s=>CreditPlan.simulate(plan,s,bonusAnnualTax);
    const results={release:sim('release'),rate:sim('rate')},selected=results[c.strategy];
    month=selected.months.some(v=>v.m===month)?month:c.start;
    const ledger=selected.months.find(v=>v.m===month)||selected.months[0];visible=ledger.events;
    get('cp-month').innerHTML=selected.months.map(v=>'<option value="'+v.m+'">'+monthName(v.m)+'</option>').join('');
    get('cp-month').value=ledger.m;get('cp-strategy').value=c.strategy;
    get('cp-prev').disabled=ledger===selected.months[0];get('cp-next').disabled=ledger===selected.months.at(-1);
    const confirmed=selected.months.filter(v=>v.m<=ledger.m).flatMap(v=>v.events).reduce((s,e)=>s+(e.actual??0)*e.sign,c.cash);
    get('cp-totals').innerHTML=[['Остаток по плану',ledger.cash],['По введённому факту',confirmed],['Обычный долг на конец месяца',ledger.ordinary],['Прибавка на досрочное',ledger.gain]].map(([k,v])=>'<div><small>'+k+'</small><b>'+money(v)+'</b></div>').join('');
    get('cp-list').innerHTML=visible.map((e,i)=>{
      const state=e.actual===null?'План':e.actual===0?'Пропущено':e.actual<e.planned?'Частично':'Факт';
      const detail=e.loan?'Проценты '+money(e.interest)+' · тело '+money(e.principal)+' · долг '+money(e.balance)+(e.arrears?' · недоплата '+money(e.arrears):'')+(e.unapplied?' · сверх долга '+money(e.unapplied):''):e.base!==undefined?'База на руки '+money(e.base):'';
      return '<article><time>'+e.date.slice(-2)+'.'+e.date.slice(5,7)+'</time><div><strong>'+esc(e.label)+'</strong><small>'+detail+'</small></div><div class="cp-amt"><b>'+(e.sign>0?'+':'−')+money(e.amount)+'</b><small>'+state+(e.actual!==null?' · план '+money(e.planned):'')+' · останется '+money(e.cash)+'</small></div><details><summary>Ввести факт</summary><form data-i="'+i+'"><label>Факт, ₽ <input name="actual" aria-label="Сумма по факту" type="number" step=".01" min="0" required value="'+(e.actual??e.planned)+'"></label><button>Сохранить</button><button type="button" data-do="full">По плану</button><button type="button" data-do="skip">Пропущено</button><button type="button" data-do="reset">Снять факт</button></form></details></article>';
    }).join('');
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
    try{const copy=JSON.parse(JSON.stringify(plan));fn(copy);save(copy);render();message('Изменения сохранены.');}
    catch(err){message('Не удалось сохранить. '+err.message);}
  }
  function fact(form,action){
    const e=visible[+form.dataset.i];
    edit(p=>{if(action==='reset')delete p.facts[e.id];else p.facts[e.id]=action==='skip'?0:action==='full'?e.planned:form.elements.actual.valueAsNumber;});
  }
  get('cp-list').onsubmit=e=>{e.preventDefault();fact(e.target,'save');};
  get('cp-list').onclick=e=>{if(e.target.dataset.do)fact(e.target.form,e.target.dataset.do);};
  get('cp-settings').onsubmit=e=>{e.preventDefault();const form=e.target;edit(p=>{for(const k of Object.keys(labels))p.config[k]=k==='bonusDate'?form.elements[k].value:form.elements[k].valueAsNumber;});};
  get('cp-strategy').onchange=e=>edit(p=>{p.config.strategy=e.target.value;});
  get('cp-forecast').onchange=render;
  get('cp-month').onchange=e=>{month=e.target.value;render();};
  for(const [id,delta] of [['cp-prev',-1],['cp-next',1]])get(id).onclick=()=>{const sel=get('cp-month');sel.selectedIndex+=delta;month=sel.value;render();};
})();
