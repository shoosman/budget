const {test} = require('node:test');
const assert = require('node:assert/strict');
const {simulate,validate} = require('../credit-engine.js');

function fixture(){
  const loan={id:'a',name:'Обычный',rate:12,edu:false,asOf:'2030-12-15',opening:2000,
    rows:[['2031-01-15',1020,1000],['2031-02-15',1010,0]]};
  return {format:'credit-plan-v1',config:{first:'2031-01',start:'2031-01',raiseFrom:'2031-01',
    gross:4000,raisePct:10,extra:0,share:50,roll:0,bonus:600,bonusDate:'2031-02-16',cash:0,strategy:'release'},
    loans:[loan,{...loan,id:'b',name:'Образование',edu:true}],flows:[],facts:{}};
}
const run=(p,hypothetical=false)=>simulate(validate(p),'release',()=>0,hypothetical).months;
test('календарь банка и разделение процентов и основного долга',()=>{
  const months=run(fixture());
  assert.equal(months[0].ordinary,1000);
  assert.equal(months[0].interest,40);
  assert.equal(months[1].ordinary,0);
  assert.equal(months[1].interest,20);
});
test('прогноз отдельно от подтверждённой чистой прибавки',()=>{
  const p=fixture();
  assert.equal(run(p)[0].budget,0);
  assert.equal(run(p,true)[0].budget,400);
  p.facts={'salary:2031-01-05':2150,'salary:2031-01-20':1900};
  const jan=run(p)[0];
  assert.equal(jan.gain,50);
  assert.deepEqual(jan.events.filter(e=>e.id.startsWith('extra:')).map(e=>e.loan),['a']);
});
test('частичная оплата и пропуск повышают следующий платёж',()=>{
  for(const amount of [0,500]){
    const p=fixture();p.facts['due:a:2031-01-15']=amount;
    const [jan,feb]=run(p);
    assert.equal(jan.balances[0].arrears,1020-amount);
    const due=feb.events.find(e=>e.id==='due:a:2031-02-15');
    assert.ok(due.planned>1010);assert.ok(due.interest>10);
  }
});
test('некорректный порядок графика отклоняется',()=>{
  const p=fixture();p.loans[0].rows.reverse();assert.throws(()=>validate(p));
});
test('изменение оклада с февраля сохраняет январь и введённый факт',()=>{
  const p=fixture();
  const before=run(p);
  p.config.salaries={'2031-02':5000};p.facts['salary:2031-02-05']=2200;
  const after=run(p);
  assert.deepEqual(after[0],before[0]);
  const feb=after[1].events.filter(e=>e.id.startsWith('salary:'));
  assert.deepEqual(feb.map(e=>e.amount),[2200,2500]);
  assert.equal(after[1].gain,700);
});
test('срез на дату до и после платежа, остаток с процентами и выбор кредитов',()=>{
  const {balanceAt}=require('../credit-engine.js');
  const p=fixture(), result=simulate(validate(p),'release',()=>0);
  const a=balanceAt(result,'2031-01-14'),b=balanceAt(result,'2031-01-15');
  assert.equal(a.debt,2000);assert.equal(a.future,2030);assert.equal(a.nextPayment.date,'2031-02-05');
  assert.equal(b.debt,1000);assert.equal(b.start,2000);assert.equal(b.interest,20);
  assert.equal(b.future,1010);assert.equal(b.futureInterest,10);assert.equal(b.cash,-40);
  assert.equal(balanceAt(result,'2031-01-15','all').debt,2000);
  assert.equal(balanceAt(result,'2031-02-28').future,0);
  for(const actual of [0,500]){
    p.facts['due:a:2031-01-15']=actual;
    const c=balanceAt(simulate(validate(p),'release',()=>0),'2031-01-15','a');
    assert.equal(c.debt,2000-Math.max(0,actual-20));
    assert.equal(c.debt+c.futureInterest,c.future);
  }
});
test('свободный остаток уходит в накопления после всех платежей и меняется вслед за фактом',()=>{
  const {balanceAt}=require('../credit-engine.js');
  const p=fixture();
  p.config.extra=100;
  const before=JSON.stringify(p);
  const result=simulate(validate(p),'release',()=>0),[jan,feb]=result.months;
  assert.equal(jan.events.at(-2).id,'extra:a:2031-01-31');
  assert.equal(jan.deposit,1860);
  assert.equal(jan.events.at(-1).savings,1860);
  assert.equal(balanceAt(result,'2031-01-30').savings,0);
  assert.equal(balanceAt(result,'2031-01-31').cash,0);
  assert.equal(balanceAt(result,'2031-02-01').savings,1860);
  assert.equal(feb.startCash,0);
  assert.equal(feb.savings,jan.deposit+feb.deposit);
  assert.equal(JSON.stringify(p),before);
  p.facts={'extra:a:2031-01-31':40};
  assert.equal(run(p)[0].deposit,1920);
  p.facts={'extra:a:2031-01-31':0};
  assert.equal(run(p)[0].deposit,1960);
});
test('дефицит переходит на следующий месяц без списания со счёта накоплений',()=>{
  const p=fixture();
  p.flows=[{name:'Покупка',date:'2031-02-28',amount:-6000,repeat:false}];
  p.config.bonusDate='2031-03-16';
  const [jan,feb,mar]=run(p);
  assert.equal(jan.savings,1960);
  assert.equal(feb.deposit,0);
  assert.equal(feb.savings,jan.savings);
  assert.ok(feb.cash<0);
  assert.equal(mar.startCash,feb.cash);
  assert.equal(feb.events.some(e=>e.savings!==undefined),false);
  assert.ok(mar.deposit>0);
});
test('последний платёж уменьшает накопления один раз и не высвобождает регулярный взнос',()=>{
  const p=fixture();
  p.config.roll=100;
  const baseline=run(p);
  p.oneOffs={c:{name:'Разовый кредит',date:'2031-01-08',amount:107,principal:100}};
  const [jan,feb]=run(p);
  assert.equal(jan.deposit,baseline[0].deposit-107);
  const event=jan.events.find(e=>e.loan==='c');
  assert.equal(event.principal,100);assert.equal(event.interest,7);
  assert.equal(feb.events.some(e=>e.loan==='c'),false);
  assert.equal(feb.budget,baseline[1].budget);
});

test('платежи с 5-го по 19-е расходуют зарплату 5-го, а долг меняется по графику банка',()=>{
  const {balanceAt}=require('../credit-engine.js');
  const p=fixture();
  const dates=['04','05','06','19','20','21'];
  p.oneOffs=Object.fromEntries(dates.map(dd=>['f'+dd,{name:'Кредит '+dd,date:'2031-01-'+dd,principal:99,amount:100}]));
  p.facts={'due:f06:2031-01-06':50,'due:f19:2031-01-19':0};
  const result=simulate(validate(p),'release',()=>0), jan=result.months[0];
  const rows=jan.events.filter(e=>e.finalOnly);
  assert.deepEqual(rows.map(e=>e.date.slice(-2)),['04','05','05','05','20','21']);
  assert.deepEqual(rows.map(e=>e.dueDate.slice(-2)),dates);
  assert.deepEqual(rows.map(e=>e.amount),[100,100,50,0,100,100]);
  const cash=d=>balanceAt(result,'2031-01-'+d).cash;
  assert.equal(cash('04'),-100);
  assert.equal(cash('05'),-100+2000-2040-150);
  assert.equal(cash('19'),cash('05'));
  assert.equal(balanceAt(result,'2031-01-05','f06').debt,99);
  assert.equal(balanceAt(result,'2031-01-06','f06').debt,50);
  assert.equal(cash('20'),cash('19')+2000-100);
});
test('фактическое пополнение заменяет прогноз и не меняет остаток до перевода',()=>{
  const {balanceAt}=require('../credit-engine.js');
  const p=fixture(),baseline=run(p)[0],id='savings:2031-01-31';
  for(const actual of [500,0,baseline.deposit+200]){
    p.facts[id]=actual;
    const result=simulate(validate(p),'release',()=>0),[jan,feb]=result.months;
    assert.equal(jan.actualDeposit,actual);assert.equal(jan.plannedDeposit,baseline.deposit);
    assert.equal(balanceAt(result,'2031-01-30').savings,0);
    const end=balanceAt(result,'2031-01-31');
    assert.equal(end.available,baseline.deposit);assert.equal(end.cash,baseline.deposit-actual);
    assert.equal(end.savings,actual);
    assert.equal(feb.startCash,Math.min(0,end.cash));assert.equal(feb.startSavings,actual);
  }
  delete p.facts[id];assert.deepEqual(run(p)[0],baseline);
});
