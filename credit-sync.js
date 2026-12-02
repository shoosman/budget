// Each device writes its own file. Simultaneous PATCH requests never replace another device's edits.
const CreditSync = (() => {
  const prefix='credit-plan-device-';
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const fields=p=>({
    ...Object.fromEntries(Object.entries(p.config).filter(([k])=>k!=='salaries').map(([k,v])=>['config/'+k,v])),
    ...Object.fromEntries(Object.entries(p.config.salaries??{}).map(([k,v])=>['salary/'+k,v])),
    ...Object.fromEntries(Object.entries(p.oneOffs??{}).map(([k,v])=>['oneOff/'+k,v])),
    ...Object.fromEntries(Object.entries(p.facts).map(([k,v])=>['fact/'+k,v]))
  });
  const stamp=id=>Date.now().toString().padStart(15,'0')+'-'+id;
  function snapshot(plan,id){return {generation:stamp(id),plan,changes:{}};}
  function change(env,plan,id){
    const changes={...env.changes}, before=fields(env.plan), after=fields(plan);
    const latest=Math.max(Date.now(),...Object.values(changes).map(c=>Number(c.time.split('-')[0])+1));
    const time=String(latest).padStart(15,'0')+'-'+id;
    for(const k of new Set([...Object.keys(before),...Object.keys(after)])){
      if(!same(before[k],after[k]))changes[k]={time,value:after[k]??null};
    }
    return {...env,plan,changes};
  }
  function merge(envelopes){
    const newest=envelopes.reduce((a,b)=>a.generation>b.generation?a:b);
    const plan=JSON.parse(JSON.stringify(newest.plan)),changes={};
    for(const env of envelopes.filter(e=>e.generation===newest.generation)){
      for(const [k,v] of Object.entries(env.changes)){
        if(!changes[k] || changes[k].time<v.time)changes[k]=v;
      }
    }
    for(const [path,{value}] of Object.entries(changes)){
      const [group,k]=path.split('/');
      if(!k || ['__proto__','constructor','prototype'].includes(k))throw Error('Некорректный ключ плана');
      let target;
      if(group==='config' && Object.hasOwn(plan.config,k))target=plan.config;
      else if(group==='salary')target=plan.config.salaries??={};
      else if(group==='oneOff')target=plan.oneOffs??={};
      else if(group==='fact')target=plan.facts;
      else throw Error('Некорректные данные синхронизации');
      if(value===null)delete target[k];else target[k]=value;
    }
    return {generation:newest.generation,plan:CreditPlan.validate(plan),changes};
  }
  function connect({getPlan,accept,status}){
    const key='credit-sync-v1';
    const meta=()=>JSON.parse(localStorage.getItem(key)||'null');
    let timer,busy=false,again=false;
    const schedule=()=>{clearTimeout(timer);timer=setTimeout(syncPlan,700);};
    function saveLocal(plan,replace){
      const m=meta();if(!m || !m.env)return;
      m.env=replace?snapshot(plan,m.device):change(m.env,plan,m.device);
      localStorage.setItem(key,JSON.stringify(m));if(!m.paused){status('Изменения сохранены здесь. Ожидается синхронизация.');schedule();}
    }
    async function syncPlan(){
      const start=meta();
      if(!start || start.paused || !cloudConnected() || start.gist!==sync.gistId)return;
      if(busy){again=true;return;}busy=true;
      try{
        const route='/gists/'+start.gist;
        const gist=await gh(route);
        if(gist.public!==false)throw Error('Для плана нужен секретный Gist.');
        const remote=[];
        for(const [name,file] of Object.entries(gist.files)){
          if(!name.startsWith(prefix)||!name.endsWith('.json'))continue;
          if(file.truncated)throw Error('Файл плана слишком велик для автоматического чтения.');
          const env=JSON.parse(file.content);
          CreditPlan.validate(env.plan);
          if(typeof env.generation!=='string' || !env.changes)throw Error('Формат облачного плана не распознан.');
          remote.push(env);
        }
        const m=meta();
        if(!m || m.paused || !cloudConnected() || m.gist!==sync.gistId || m.gist!==start.gist)return;
        let local=m.env, existing=getPlan();
        if(!local && remote.length && existing && !same(existing,merge(remote).plan)){
          if(!m.choice){status('На устройствах разные планы. Выберите, какую копию использовать.',true);return;}
          if(m.choice==='local')local=snapshot(existing,m.device);
        }else if(!local && existing && !remote.length)local=snapshot(existing,m.device);
        if(!local && !remote.length){status('Ожидаем план. На устройстве с планом нажмите «Синхронизировать план».');
          if(!document.hidden){clearTimeout(timer);timer=setTimeout(syncPlan,30000);}
          return;}
        const merged=merge(local?[...remote,local]:remote);
        m.env=merged;delete m.choice;localStorage.setItem(key,JSON.stringify(m));
        if(!same(existing,merged.plan))accept(merged.plan);
        const name=prefix+m.device+'.json',content=JSON.stringify(merged);
        if(gist.files[name]?.content!==content){
          await gh(route,{method:'PATCH',body:JSON.stringify({files:{[name]:{content}}})});
        }
        status('План синхронизирован · '+new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}));
      }catch(e){status('План сохранён на устройстве. '+e.message+' Повторите синхронизацию.');}
      finally{busy=false;if(again){again=false;schedule();}}
    }
    function enable(choice){
      if(!cloudConnected()){status('Сначала подключите синхронизацию бюджета в меню.');return;}
      const old=meta();
      if(old && old.gist!==sync.gistId){status('Подключён другой Gist. Верните подключение к исходному бюджету.');return;}
      const m=old??{gist:sync.gistId,device:crypto.randomUUID()};
      m.paused=false;if(choice)m.choice=choice;
      localStorage.setItem(key,JSON.stringify(m));return syncPlan();
    }
    window.addEventListener('online',schedule);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule();});
    window.addEventListener('budget-cloud-ready',schedule);
    schedule();
    function pause(){
      const m=meta();if(!m)return;
      m.paused=true;localStorage.setItem(key,JSON.stringify(m));
      status('Синхронизация приостановлена. Копии сохранены.');
    }
    return {enable,saveLocal,syncPlan,pause,enabled:()=>{const m=meta();return !!m && !m.paused;}};
  }
  return {connect,merge,change,snapshot};
})();
