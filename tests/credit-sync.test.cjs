const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const api=vm.runInNewContext(fs.readFileSync(require.resolve('../credit-sync.js'),'utf8')+';CreditSync',{CreditPlan:{validate:p=>p}});
test('отдельные правки с двух устройств и отмена факта объединяются',()=>{
  const base=api.snapshot({config:{gross:5000},facts:{old:100}},'a');
  const a=api.change(base,{config:{gross:5000},facts:{old:100,new:50}},'desktop');
  const b=api.change(base,{config:{gross:5000,salaries:{'2031-02':6000}},facts:{}},'phone');
  for(const order of [[a,b],[b,a]]){
    const p=api.merge(order).plan;
    assert.equal(p.facts.new,50);assert.equal(p.facts.old,undefined);assert.equal(p.config.salaries['2031-02'],6000);
  }
});
