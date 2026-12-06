/* Account-owned learning diary; training data comes only from the embedded trainer. */
const dailyState = {user:null, frame:null, rows:[], diary:[], student:null, busy:false};
const dayKey = value => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value)).replaceAll('/','-');
const safe = value => String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const outboxKey = uid => 'mentor-outbox-v1:'+uid;
function pending(uid){try{return JSON.parse(localStorage.getItem(outboxKey(uid))||'[]');}catch{return [];}}
function storePending(uid,rows){localStorage.setItem(outboxKey(uid),JSON.stringify(rows));}
function syncNotice(text){const el=document.getElementById('syncNotice');if(el)el.textContent=text;}
function syncTraining(){
 if(dailyState.syncPromise)return dailyState.syncPromise;
 dailyState.syncPromise=runTrainingSync().finally(()=>{dailyState.syncPromise=null;});
 return dailyState.syncPromise;
}
async function runTrainingSync(){
 if(dailyState.busy||!dailyState.user)return;
 const uid=dailyState.user;dailyState.busy=true;
 try{
  while(pending(uid).length){
   const row=pending(uid)[0];
   const {data:{session}}=await client.auth.getSession();
   if(session?.user.id!==uid)break;
   const {error}=await client.from('training_records').insert(row);
   if(error&&error.code!=='23505')throw error;
   storePending(uid,pending(uid).filter(r=>r.id!==row.id));
  }
  syncNotice(pending(uid).length?'有记录等待同步，请保持登录。':'训练记录已保存到账号');
 }catch{syncNotice('网络暂不可用，记录已暂存在此设备。联网后点击“重试同步”，请勿清除浏览器数据。');}
 finally{dailyState.busy=false;}
}
window.addEventListener('online',syncTraining);
window.addEventListener('message',async event=>{
 if(event.origin!==location.origin||!dailyState.frame||event.source!==dailyState.frame.contentWindow||event.data?.type!=='mentor-attempt-v1')return;
 const row=event.data.record,uid=dailyState.user;
 if(!uid||!row||typeof row.id!=='string'||typeof row.question_id!=='string')return;
 const record={id:row.id,user_id:uid,question_id:row.question_id,kind:row.kind,mode:row.mode,answer:row.answer??null,correct:row.correct??null,score:row.score??null,max_score:row.max_score??null,seconds:Math.min(86400,Math.max(0,Math.round(row.seconds||0))),self_rating:row.self_rating??null,completed_at:new Date().toISOString()};
 try{const rows=pending(uid);if(!rows.some(r=>r.id===record.id))rows.push(record);storePending(uid,rows);}
 catch{syncNotice('此设备无法暂存记录，请先停止训练，避免记录丢失。');return;}
 syncNotice('正在保存训练记录…');await syncTraining();
});
function closeDailyTraining(){
 const dialog=document.getElementById('dailyTrainer');
 if(dialog?.open)dialog.close();
 if(dailyState.frame){dailyState.frame.src='about:blank';dailyState.frame=null;}
}
function clearDaily(){closeDailyTraining();dailyState.user=null;dailyState.rows=[];dailyState.diary=[];dailyState.student=null;}
client?.auth.onAuthStateChange((event,session)=>{
 if(dailyState.user&&session?.user.id!==dailyState.user){clearDaily();view.replaceChildren();status.textContent='账号状态已变化，请刷新页面后继续。';}
});
async function openDaily(profile){
 dailyState.user=profile.id;
 dailyState.student=null;
 view.innerHTML=`<section class="welcome"><div><p class="eyebrow">MY MUSIC JOURNAL</p><h2>${safe(profile.name)}，今天练了什么？</h2><p>每天留下一点记录，看见自己的进步。</p></div><button id="dailyLogout" class="quiet">退出登录</button></section>
 <nav class="dailyNav"><button id="showMine">我的日常</button><button id="startTraining">开始训练</button><button id="legacyClass" class="quiet">${profile.role==='teacher'?'学生与作业':'关联老师与作业'}</button></nav>
 <p id="syncNotice" role="status"></p><button id="retrySync" class="quiet small">重试同步</button>
 <div id="dailyStats" class="stats"></div>
 <div class="dailyGrid"><section id="diaryEditor"><p class="eyebrow">TODAY’S PRACTICE</p><h2>记一次练习</h2><form id="diaryForm"><input name="entryId" type="hidden"><div class="two"><label>练习日期<input name="date" type="date" required value="${dayKey(Date.now())}" max="${dayKey(Date.now())}"></label><label>练习时长（分钟）<input name="minutes" type="number" min="1" max="1440" required placeholder="例如 30"></label></div><label>曲目 / 练习内容<input name="repertoire" maxlength="200" required placeholder="例如：音阶、车尔尼第 8 条、视唱"></label><label>心得与遇到的问题<textarea name="notes" maxlength="4000" rows="4" placeholder="今天哪里进步了？哪里还需要再练？"></textarea></label><button type="submit">保存练习日记</button><button type="button" id="cancelDiary" class="quiet">清空 / 取消修改</button></form><p class="hint">日记由你填写。网站训练会另外自动记录，不会和手填时长相加。</p></section>
 <section><p class="eyebrow">YOUR ROUTINE</p><h2>今天从这里开始</h2><p>乐理、听音、节奏、旋律、视唱与模拟考试，继续使用原来的固定题库。</p><button id="startTraining2">进入训练中心</button><p class="hint">交答案后自动记录题号与成绩。视唱记录完成时长和自评，暂不自动判断音准。</p><div id="teacherStudents"></div></section></div>
 <section><div class="historyHead"><div><p class="eyebrow">LEARNING HISTORY</p><h2 id="historyTitle">我的历史记录</h2></div><label>查看日期<input type="date" id="historyDate"></label><button id="clearDate" class="quiet">全部日期</button></div><div class="dailyNav"><button id="historyDiary">练习日记</button><button id="historyTraining">训练记录</button><button id="historyWrong">待复习错题</button></div><p id="historySummary"></p><div id="dailyHistory"></div><button id="loadMore" class="quiet">加载更早记录</button></section>
 <dialog id="dailyTrainer"><div class="trainerHead"><button id="exitTraining">结束训练，查看记录</button><span>完成作答后自动保存 · 视唱需点击“唱完了”</span></div><iframe id="dailyFrame" title="训练中心"></iframe></dialog>`;
 document.getElementById('dailyLogout').onclick=async()=>{try{await checked(client.auth.signOut());clearDaily();await refresh();}catch(e){status.textContent='退出失败，请重试。';}};
 document.getElementById('legacyClass').onclick=()=>refresh(true);
 document.getElementById('showMine').onclick=()=>openDaily(profile);
 const start=(qid)=>{
  const frame=document.getElementById('dailyFrame');dailyState.frame=frame;
  frame.src='./training.html'+(qid?'?question='+encodeURIComponent(qid):'');
  document.getElementById('dailyTrainer').showModal();
 };
 for(const id of ['startTraining','startTraining2'])document.getElementById(id).onclick=()=>start();
 document.getElementById('exitTraining').onclick=()=>document.getElementById('dailyTrainer').close();
 document.getElementById('dailyTrainer').onclose=async()=>{closeDailyTraining();await syncTraining();await loadDaily(profile);};
 document.getElementById('retrySync').onclick=async()=>{await syncTraining();await loadDaily(profile);};
 document.getElementById('cancelDiary').onclick=()=>{document.getElementById('diaryForm').reset();document.querySelector('[name=entryId]').value='';};
 form('diaryForm',async data=>{
  const row={user_id:profile.id,practice_date:data.get('date'),minutes:Number(data.get('minutes')),repertoire:data.get('repertoire').trim(),notes:data.get('notes').trim()};
  if(!row.repertoire||row.practice_date>dayKey(Date.now()))throw new Error('请填写练习内容，并选择今天或过去的日期。');
  const entryId=data.get('entryId');
  await checked(entryId?client.from('practice_diary').update(row).eq('id',entryId).eq('user_id',profile.id):client.from('practice_diary').insert(row));
  document.getElementById('diaryForm').reset();document.querySelector('[name=entryId]').value='';status.textContent='练习日记已保存到账号。';await loadDaily(profile);
 });
 let mode='diary',limit=100;
 const draw=()=>renderDailyHistory(mode,start,profile);
 ['Diary','Training','Wrong'].forEach((label,i)=>document.getElementById('history'+label).onclick=()=>{mode=['diary','training','wrong'][i];draw();});
 document.getElementById('historyDate').onchange=draw;
 document.getElementById('clearDate').onclick=()=>{document.getElementById('historyDate').value='';draw();};
 document.getElementById('loadMore').onclick=async()=>{limit+=100;await loadDaily(profile,limit);draw();};
 dailyState.draw=draw;
 if(profile.role==='teacher'){
  const relations=await checked(client.from('classes').select('student_id').eq('teacher_id',profile.id));
  const people=relations.length?await checked(client.from('profiles').select('id,name').in('id',relations.map(r=>r.student_id))):[];
  document.getElementById('teacherStudents').innerHTML='<h3>查看学生日常</h3>'+(people.length?'<label>选择学生<select id="studentHistory"><option value="">我的记录</option>'+people.map(p=>`<option value="${safe(p.id)}">${safe(p.name)}</option>`).join('')+'</select></label>':'<p>学生关联你的教师代码后，可在这里查看他们的日常记录。</p>');
  if(people.length)document.getElementById('studentHistory').onchange=async e=>{dailyState.student=e.target.value||null;document.getElementById('historyTitle').textContent=dailyState.student?people.find(p=>p.id===dailyState.student).name+'的历史记录':'我的历史记录';limit=100;await loadDaily(profile);};
 }
 await syncTraining();await loadDaily(profile);
 if(new URLSearchParams(location.search).get('train')==='1'){
  history.replaceState(null,'',location.pathname);start();
 }
}
async function loadDaily(profile,limit=100){
 const uid=dailyState.student||profile.id;
 const [diary,rows]=await Promise.all([
  checked(client.from('practice_diary').select('*').eq('user_id',uid).order('practice_date',{ascending:false}).order('created_at',{ascending:false}).limit(limit)),
  checked(client.from('training_records').select('*').eq('user_id',uid).order('completed_at',{ascending:false}).limit(limit))
 ]);
 if(dailyState.user!==profile.id||(dailyState.student||profile.id)!==uid)return;
 dailyState.diary=diary;dailyState.rows=rows;
 const today=dayKey(Date.now()),todayDiary=diary.filter(r=>r.practice_date===today),todayRows=rows.filter(r=>dayKey(r.completed_at)===today),graded=todayRows.filter(r=>r.mode!=='sight');
 document.getElementById('dailyStats').innerHTML=[['今日手填练习',todayDiary.reduce((a,r)=>a+r.minutes,0)+' 分钟'],['今日训练作答',todayRows.length+' 次'],['今日答题正确率',graded.length?Math.round(100*graded.filter(r=>r.correct).length/graded.length)+'%':'—']].map(([label,value])=>`<div><span>${label}</span><strong>${value}</strong></div>`).join('');
 document.getElementById('loadMore').hidden=diary.length<limit&&rows.length<limit;
 document.getElementById('historySummary').textContent=`已加载 ${diary.length} 篇日记、${rows.length} 次训练。统计基于已加载记录；训练时长为页面活跃时长。`;
 dailyState.draw?.();
}
function renderDailyHistory(mode,start,profile){
 const date=document.getElementById('historyDate').value,other=!!dailyState.student;
 let rows=mode==='diary'?dailyState.diary:dailyState.rows;
 if(mode==='wrong'){
  const latest=new Map();for(const r of rows)if(r.mode!=='sight'&&!latest.has(r.question_id))latest.set(r.question_id,r);
  rows=[...latest.values()].filter(r=>!r.correct);
 }
 if(date)rows=rows.filter(r=>(mode==='diary'?r.practice_date:dayKey(r.completed_at))===date);
 const target=document.getElementById('dailyHistory');
 target.innerHTML=rows.length?rows.map(r=>mode==='diary'?`<article class="entry"><div class="entryMeta">${safe(r.practice_date)} · ${r.minutes} 分钟</div><h3>${safe(r.repertoire)}</h3><p>${safe(r.notes)||'没有填写心得'}</p>${!other?`<button class="quiet" data-edit-diary="${r.id}">修改这篇</button>`:''}</article>`:`<article class="entry"><div class="entryMeta">${safe(new Date(r.completed_at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}))} · ${Math.round(r.seconds/60*10)/10} 分钟</div><h3>${safe(r.kind)} · ${safe(r.question_id)}</h3><p>${r.mode==='sight'?'视唱完成 · 自评：'+safe(r.self_rating||'未填写'):(r.correct?'答对':'待复习')+' · '+r.score+' / '+r.max_score+' 分'}${r.mode==='exam'?' · 模拟考试':''}</p>${r.mode!=='sight'?'<details><summary>查看作答</summary><p>'+safe(r.answer===null?'未作答':typeof r.answer==='string'?r.answer:JSON.stringify(r.answer))+'</p></details>':''}<button class="quiet" data-retry="${safe(r.question_id)}">打开此题复习</button></article>`).join(''):`<p class="empty">${mode==='diary'?'还没有练习日记，写下今天的第一篇吧。':mode==='wrong'?'已加载记录中没有待复习错题。':'还没有训练记录，完成一道题后会自动出现在这里。'}</p>`;
 target.querySelectorAll('[data-retry]').forEach(b=>b.onclick=()=>start(b.dataset.retry));
 target.querySelectorAll('[data-edit-diary]').forEach(b=>b.onclick=()=>{
  const row=dailyState.diary.find(r=>r.id===b.dataset.editDiary),f=document.getElementById('diaryForm');
  for(const [k,v] of Object.entries({entryId:row.id,date:row.practice_date,minutes:row.minutes,repertoire:row.repertoire,notes:row.notes}))f.elements[k].value=v;
  document.getElementById('diaryEditor').scrollIntoView({behavior:'smooth'});
 });
}
