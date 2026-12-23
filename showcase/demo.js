'use strict';
const $=id=>document.getElementById(id);
const rows=['完成','超时','完成','完成','完成','输入缺失','完成','完成','完成','超时','完成','完成'];
const count=state=>rows.filter(x=>x===state).length;
const summary='共 '+rows.length+' 项 · 完成 '+count('完成')+' 项 · 失败 '+(rows.length-count('完成'))+' 项';
const causes='超时 '+count('超时')+' 项，输入缺失 '+count('输入缺失')+' 项';
const advice='建议优先排查超时任务，并在派工前检查必填字段。';
const report=['# daming 任务周报','浏览器演示 · 合成数据',summary,causes,advice,'## 明细',...rows.map((v,i)=>'- T'+(101+i)+' · '+v)].join('\n\n');
const sample=rows.map((x,i)=>'T'+(101+i)+' '+x).reduce((s,v,i)=>s+(i%3===0?'\n':'    ')+v,'').trim();
const review={name:'审查',agent:'Gemini',input:'核对任务总数、失败原因和报告结论。',output:'核验通过 · '+summary+'\n失败归因与样例逐条相符。\n'+advice};
const build={name:'生成周报',agent:'Codex',input:'按任务状态汇总样例，生成 Markdown 报告。',output:summary+'\n'+causes+'\n'+advice};
const modes={
 pair:[{name:'规划',agent:'Gemini',input:'读取任务状态，统计完成数量并分析失败原因。',output:'1. 按任务编号去重\n2. 汇总成功数和失败数，分类统计异常\n3. 生成周报并交叉核对总数'},build,review],
 team:[{name:'主控派工',agent:'Gemini',input:'拆分报告编写和独立核验任务。',output:'Worker 1 → 汇总任务，编写报告\nWorker 2 → 独立统计异常编号\n主控 → 对照两份结果后交付'},
 {...build,agent:'Worker 1'},
 {name:'独立核验',agent:'Worker 2',input:'从原始样例重新筛选失败项，核对原因。',output:rows.map((v,i)=>v==='完成'?'':'T'+(101+i)+' · '+v).filter(Boolean).join('\n')},
 {...review,name:'汇总审查'}]
};
let mode='pair',selected=0,completed=0,running=false,timer,loss=false;
const log=[],processed=new Set();
$('download').href=URL.createObjectURL(new Blob([report],{type:'text/markdown;charset=utf-8'}));
function event(label,delivered=true){
 const id=log.length+1;
 log.push({id,label});
 if(delivered)processed.add(id);
}
function audit(){
 $('saved').textContent=log.length;
 $('pending').textContent=log.length-processed.size;
 $('done').textContent=processed.size;
 $('audit').classList.toggle('warn',loss);
 $('lose').disabled=running||!completed||loss;
 $('events').replaceChildren(...log.map(e=>{
  const item=document.createElement('li');
  item.textContent=e.label+' · '+(processed.has(e.id)?'已处理':'未确认，等待补发');
  return item;
 }));
}
function render(){
 const steps=modes[mode],complete=!running&&completed===steps.length;
 $('count').textContent=completed+' / '+steps.length+' 已完成';
 $('run').disabled=running||loss;
 $('run').textContent=running?'运行中…':complete?'再次运行 ↻':'运行演示 →';
 for(const k of Object.keys(modes)){
   $(k).setAttribute('aria-pressed',String(k===mode));
   $(k).disabled=running||loss;
 }
 $('steps').replaceChildren(...steps.map((s,i)=>{
   const b=document.createElement('button');
   b.className=i<completed?'pass':i===completed?'active':'';
   b.setAttribute('aria-current',String(selected===i));
   b.innerHTML='<span class="num">'+(i<completed?'✓':'0'+(i+1))+'</span><span>'+s.name+'<small>'+s.agent+'</small></span>';
   b.onclick=()=>{selected=i;render();$('steps').children[i].focus({preventScroll:true})};
   return b;
 }));
 const current=steps[selected],available=selected<completed;
 $('title').textContent=current.name+' · '+current.agent;
 $('badge').textContent=available?'已完成':running&&selected===completed?'执行中':'待执行';
 $('badge').className=available?'pass':'';
 $('detail').innerHTML='<h3>步骤目标</h3><p></p><h3></h3><pre></pre>';
 $('detail').querySelector('p').textContent=current.input;
 $('detail').querySelectorAll('h3')[1].textContent=available?'输出 · STEP 0'+(selected+1):'任务输入 · 合成数据';
 $('detail').querySelector('pre').textContent=available?current.output:sample;
 $('download').hidden=!complete;
 $('restart').hidden=!running&&!complete&&!log.length;
 audit();
}
function reset(){
 clearTimeout(timer);running=loss=false;selected=completed=0;log.length=0;processed.clear();
 $('lab').textContent='运行后可模拟一条消息丢失，观察状态恢复。';
 $('lose').textContent='模拟消息丢失';
 $('events').parentElement.open=false;
 render();
}
function advance(){
 const step=modes[mode][completed];
 if(!step){
   running=false;selected=completed-1;
   event('交付周报');
   $('lab').textContent='周报已生成。试着丢弃下一条审计消息，查看入库数与已处理数的变化。';
   render();return;
 }
 selected=completed;
 event(step.name+' · 开始');render();
 timer=setTimeout(()=>{
   completed++;
   event(step.name+' · 完成');render();
   if(completed===modes[mode].length)advance();
   else timer=setTimeout(advance,900);
 },850);
}
for(const k of Object.keys(modes))$(k).onclick=()=>{if(k!==mode){mode=k;reset()}};
$('restart').onclick=reset;
$('run').onclick=()=>{reset();running=true;event('创建任务');$('lab').textContent='每个步骤的开始与结束都会新增一条事件。';advance()};
$('lose').onclick=()=>{
 loss=true;event('归档周报',false);
 const id=log.length;
 $('events').parentElement.open=true;
 $('lab').textContent='事件 '+id+' 已入库，消息在投递时丢失。模拟等待 3 秒后自动补发，实际服务的补发窗口为 60 秒。';
 $('lose').textContent='等待补发…';audit();
 timer=setTimeout(()=>{
   loss=false;processed.add(id);
   log[id-1].label+=' · 已补发';
   $('lab').textContent='事件 '+id+' 已重新投递并确认。入库总数保持不变，积压已归零。';
   $('lose').textContent='再次模拟丢失';audit();
 },3000);
};
render();
