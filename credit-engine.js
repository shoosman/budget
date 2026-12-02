// Monetary values are rubles; posted amounts are rounded to kopecks.
const CreditPlan = (() => {
  const round = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const day = d => Date.parse(d + 'T00:00:00Z') / 86400000;
  const iso = d => d.toISOString().slice(0, 10);
  const endOf = m => iso(new Date(Date.UTC(+m.slice(0,4), +m.slice(5), 0)));
  const next = m => iso(new Date((day(endOf(m)) + 1) * 86400000)).slice(0,7);
  const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
  function validate(p) {
    const check = b => { if (!b) throw Error('Проверьте формат плана, даты и суммы.'); };
    const number = n => Number.isFinite(n) && Math.abs(n) < 1e12;
    const date = d => typeof d === 'string' && /^20\d\d-\d\d-\d\d$/.test(d) && Number.isFinite(day(d)) && iso(new Date(day(d)*86400000)) === d;
    const month = m => date(m+'-01');
    check(p?.format === 'credit-plan-v1' && p.config && Array.isArray(p.loans) && p.loans.length && Array.isArray(p.flows));
    const c=p.config;
    check([c.first,c.start,c.raiseFrom].every(month) && c.first <= c.start && c.start <= c.raiseFrom && date(c.bonusDate) && c.bonusDate >= c.first+'-01');
    check(['gross','raisePct','share','roll','extra','bonus','cash'].every(k => number(c[k]) && (k==='cash'||c[k]>=0)));
    check(c.share<=100 && c.roll<=100 && ['release','rate'].includes(c.strategy));
    const history=c.salaries??{};
    check(typeof history==='object' && !Array.isArray(history) && Object.entries(history).every(([m,v])=>month(m) && m>=c.start && number(v) && v>=0));
    const ids=new Set();
    for(const l of p.loans){
      check(typeof l.id==='string' && /^[a-zA-Z0-9_-]+$/.test(l.id) && !ids.has(l.id) && typeof l.name==='string' && typeof l.edu==='boolean');
      ids.add(l.id);
      check(number(l.opening) && l.opening>0 && number(l.rate) && l.rate>=0 && date(l.asOf) && l.asOf<c.first+'-01' && Array.isArray(l.rows) && l.rows.length);
      let prev=l.asOf, balance=l.opening;
      for(const row of l.rows){
        check(Array.isArray(row) && row.length===3);
        const [d,a,b]=row;
        check(date(d) && d>prev && d>=c.first+'-01' && number(a) && a>=0 && number(b) && b>=0 && b<=balance && round(a+b-balance)>=0);
        prev=d;balance=b;
      }
      check(balance===0);
    }
    check(p.oneOffs===undefined || (p.oneOffs!==null && typeof p.oneOffs==='object' && !Array.isArray(p.oneOffs)));
    for(const [id,f] of Object.entries(p.oneOffs??{})){
      check(/^[a-zA-Z0-9_-]+$/.test(id) && !['__proto__','constructor','prototype'].includes(id) && !ids.has(id) && f && typeof f.name==='string' && f.name.trim());
      check(date(f.date) && f.date>=c.first+'-01' && number(f.principal) && f.principal>0 && number(f.amount) && f.amount>=f.principal);
    }
    check(p.flows.every(f=>typeof f.name==='string' && date(f.date) && number(f.amount) && typeof f.repeat==='boolean'));
    check(p.facts && typeof p.facts==='object' && !Array.isArray(p.facts) && Object.values(p.facts).every(v=>number(v)&&v>=0));
    return p;
  }
  function simulate(p, strategy, annualTax, forecast = false) {
    const c=p.config, months=[], facts=p.facts;
    const changes=Object.keys(c.salaries??{}).sort();
    const oneOffs=Object.entries(p.oneOffs??{}).map(([id,f])=>({id,name:f.name,edu:false,finalOnly:true,rate:0,
      opening:f.principal,asOf:iso(new Date((day(c.first+'-01')-1)*86400000)),rows:[[f.date,f.amount,0]]}));
    const loans=[...p.loans,...oneOffs].map(l=>({...l, balance:l.opening, interest:0, arrears:0, index:0, last:l.asOf, closed:null,
      regular:l.rows.find(r=>r[0]>=c.start+'-01')?.[1] || l.rows[0][1]}));
    let cash=c.cash, savings=0, totalInterest=0, grossY=0, baseY=0;
    const end=[c.bonusDate,...loans.map(l=>l.rows.at(-1)[0])].sort().at(-1).slice(0,7);
    function accrue(l,d) {
      if(d<=l.last || !l.balance)return;
      const row=l.rows[l.index];
      const prev=l.rows[l.index-1] || [l.asOf,0,l.opening];
      // The bank's own interest split includes grace periods and day-count conventions.
      const perDay=row && prev[2]>0 ? round(row[1]+row[2]-prev[2])/prev[2]/(day(row[0])-day(prev[0])) : l.rate/100/365;
      l.interest+=l.balance*perDay*(day(d)-day(l.last)); l.last=d;
    }
    for(let m=c.first;months.length<1200;m=next(m)){
      if(m>end && loans.every(l=>l.closed))break;
      if(m.endsWith('-01')){grossY=0;baseY=0;}
      if(months.length)cash=Math.min(0,cash);
      const last=endOf(m), events=[], queue=[], startCash=cash, startSavings=savings;
      let actualSalary=0,baseConfirmed=0,unconfirmed=0,bonusReceived=0,paidInterest=0;
      const released=round(loans.filter(l=>!l.edu && !l.finalOnly && l.closed && l.closed.slice(0,7)<m).reduce((s,l)=>s+l.regular,0));
      function entry(id,date,label,planned,sign,detail={}) {
        const actual=own(facts,id)?facts[id]:null;
        const amount=actual??planned;
        cash=round(cash+sign*amount);
        const e={id,date,label,planned,actual,amount,sign,cash,...detail};events.push(e);return e;
      }
      function post(l,d,id,label,planned,dueDate) {
        const due=round(l.balance+l.interest);
        const e=entry(id,d,label,planned,-1,{loan:l.id,...(dueDate?{dueDate}:{}),...(l.finalOnly?{finalOnly:true}:{})});
        const applied=Math.min(due,e.amount);
        e.interest=Math.min(round(l.interest),applied);
        e.principal=round(applied-e.interest);
        e.unapplied=round(e.amount-applied);
        paidInterest+=e.interest;
        l.interest=round(l.interest-e.interest); l.balance=round(l.balance-e.principal);
        if(dueDate)l.arrears=round(Math.min(l.balance+l.interest,Math.max(0,planned-applied)));
        else l.arrears=round(Math.max(0,l.arrears-applied));
        if(!l.balance && !l.interest && !l.closed)l.closed=dueDate||d;
        e.balance=l.balance;e.arrears=l.arrears;return e;
      }
      function schedule(d,order,fn,bankDate=d){queue.push({d,order,fn,bankDate});}
      const effective=changes.filter(from=>from<=m).at(-1);
      const salary=effective ? c.salaries[effective] : c.gross;
      const scenario=forecast && m>=c.raiseFrom && (!effective || effective<c.raiseFrom);
      if(m>=c.start)for(const [dd,share] of [['05',c.share],['20',100-c.share]]){
        const d=m+'-'+dd;
        schedule(d,0,()=>{
          const baseGross=c.gross*share/100, gross=salary*share/100*(scenario?1+c.raisePct/100:1);
          const net=(amount,ytd)=>round(amount-Math.round(annualTax(ytd+amount))+Math.round(annualTax(ytd)));
          const base=net(baseGross,baseY), forecastNet=net(gross,grossY);
          const e=entry('salary:'+d,d,'Зарплата на руки',forecastNet,1,{base});
          actualSalary+=e.amount;baseConfirmed+=base;
          grossY+=gross;baseY+=baseGross;
        });
      }
      if(c.bonusDate.startsWith(m))schedule(c.bonusDate,0,()=>{
        const e=entry('bonus:'+c.bonusDate,c.bonusDate,'Премия на руки',c.bonus,1);
        bonusReceived=e.actual??(forecast?e.planned:0);if(e.actual===null && !forecast)unconfirmed+=e.planned;
      });
      p.flows.forEach((f,i)=>{
        if(f.date.slice(0,7)!==m && !(f.repeat && f.date.slice(0,7)<m))return;
        const d=m+'-'+String(Math.min(+f.date.slice(-2),+last.slice(-2))).padStart(2,'0');
        schedule(d,f.amount>=0?0:1,()=>entry('flow:'+i+':'+m,d,f.name,Math.abs(f.amount),Math.sign(f.amount)));
      });
      for(const l of loans){
        const rows=l.rows.filter(r=>r[0].startsWith(m));
        if(!rows.length && l.index===l.rows.length && !l.closed)rows.push([last,l.regular,0]);
        for(const [dueDate,amount] of rows){
          const dd=Number(dueDate.slice(-2));
          const payDate=dd>=5 && dd<20?m+'-05':dueDate;
          schedule(payDate,2,()=>{
            // Budget the cash on payday, but keep the bank's interest period and recorded payment ID.
            accrue(l,dueDate);
            const id='due:'+l.id+':'+dueDate;
            if(!l.closed || own(facts,id))post(l,payDate,id,l.name,round(Math.min(l.balance+l.interest,amount+l.arrears)),dueDate);
            if(l.index<l.rows.length)l.index++;
          },dueDate);
        }
      }
      queue.sort((a,b)=>a.d.localeCompare(b.d)||a.order-b.order||a.bankDate.localeCompare(b.bankDate)).forEach(e=>e.fn());
      const gain=m>=c.raiseFrom?round(Math.max(0,actualSalary-baseConfirmed)):0;
      let budget=m>=c.start?round(Math.min(Math.max(0,cash-unconfirmed),c.extra+released*c.roll/100+gain+bonusReceived)):0;
      const eligible=loans.filter(l=>!l.edu);
      eligible.forEach(l=>accrue(l,last));
      const priority=l=>strategy==='rate'?l.rate:l.regular/Math.max(.01,l.balance+l.interest);
      eligible.sort((a,b)=>priority(b)-priority(a)||b.rate-a.rate||a.id.localeCompare(b.id));
      // Retain a recorded allocation when another strategy or an earlier fact changes.
      const extraId=l=>'extra:'+l.id+':'+last;
      const prepay=eligible.filter(l=>!l.finalOnly);
      const recorded=prepay.filter(l=>own(facts,extraId(l)));
      let plannedPool=budget;
      for(const l of [...recorded,...prepay.filter(l=>!own(facts,extraId(l)))]){
        const desired=round(Math.min(l.balance+l.interest,plannedPool));
        if(desired || own(facts,extraId(l))){
          const e=post(l,last,extraId(l),l.name+' · досрочно',desired,false);
          // A skipped or reduced extra remains available cash, not a second payment.
          plannedPool=round(Math.max(0,plannedPool-Math.max(desired,e.amount)));
        }
      }
      const cashBeforeDeposit=cash, plannedDeposit=Math.max(0,cash);
      const depositId='savings:'+last, actualDeposit=facts[depositId]??null;
      const deposit=actualDeposit??plannedDeposit;
      if(deposit>0 || actualDeposit!==null){
        savings=round(savings+deposit);
        cash=round(cash-deposit);
        events.push({id:depositId,date:last,label:'На накопительный счёт',planned:plannedDeposit,actual:actualDeposit,
          amount:deposit,sign:-1,cash,savings});
      }
      totalInterest=round(totalInterest+paidInterest);
      months.push({m,events,cash,startCash,savings,startSavings,cashBeforeDeposit,plannedDeposit,actualDeposit,deposit,gain,released,budget,interest:round(paidInterest),balances:loans.map(l=>({id:l.id,balance:l.balance,arrears:l.arrears})),ordinary:round(eligible.reduce((s,l)=>s+l.balance,0))});
    }
    return {months,totalInterest,loans};
  }
  function balanceAt(result,date,group='ordinary'){
    const selected=result.loans.filter(l=>group==='all' || (group==='ordinary'?!l.edu:group==='education'?l.edu:l.id===group));
    const loans=new Set(selected.map(l=>l.id));
    const month=date.slice(0,7);
    const ledger=result.months.find(m=>m.m===month);
    let debt=selected.reduce((sum,l)=>sum+l.opening,0), cash=ledger.startCash, savings=ledger.startSavings;
    let principal=0, interest=0, futurePrincipal=0, futureInterest=0, nextPayment=null;
    const after=new Map();
    for(const period of result.months){
      for(const event of period.events){
        if(period===ledger && event.date<=date){
          cash=event.cash;
          if(event.savings!==undefined)savings=event.savings;
        }
        if(!loans.has(event.loan))continue;
        if(!nextPayment && event.date>date && event.amount>0)nextPayment=event;
        if((event.dueDate??event.date)<=date){
          debt-=event.principal;
          if(period===ledger){principal+=event.principal;interest+=event.interest;}
        }else{
          futurePrincipal+=event.principal;futureInterest+=event.interest;
        }
      }
    }
    let running=round(debt+principal);
    for(const event of ledger.events)if(loans.has(event.loan)){
      running=round(running-event.principal);after.set(event.id,running);
    }
    const available=date===endOf(month)?ledger.cashBeforeDeposit:cash;
    return {debt:round(debt),start:round(debt+principal),cash,available,savings,principal:round(principal),interest:round(interest),
      future:round(futurePrincipal+futureInterest),futureInterest:round(futureInterest),nextPayment,after,loans};
  }
  return {simulate,validate,balanceAt};
})();
if(typeof module!=='undefined')module.exports=CreditPlan;
