function authError(error){
 const message=String(error?.message||'');
 const seconds=message.match(/after (\d+) seconds/);
 if(seconds)return '请求过于频繁，请等待 '+seconds[1]+' 秒。若刚注册过，请先检查验证邮件，不要重复注册。';
 if(/Email not confirmed/i.test(message))return '邮箱尚未验证，请先打开验证邮件中的链接，再登录。';
 if(/Invalid login credentials/i.test(message))return '邮箱或密码不正确，请检查后重试。';
 if(/fetch|network/i.test(message))return '网络连接失败，请检查网络后重试。';
 return '操作未完成：'+message;
}
const view = document.getElementById('view');
const status = document.getElementById('status');
const config = window.MENTOR_CONFIG;
const client = config?.url && config?.key && window.supabase
  ? window.supabase.createClient(config.url, config.key) : null;
let renderVersion = 0;
const input = (label, name, type = 'text', extra = '') =>
  '<label>' + label + '<input name="' + name + '" type="' + type + '" required ' + extra + '></label>';
const button = label => '<button type="submit">' + label + '</button>';
function node(tag, value, parent) {
  const el = document.createElement(tag);
  el.textContent = value;
  parent.append(el);
  return el;
}
async function checked(request) {
  const {data, error} = await request;
  if (error) throw error;
  return data;
}
function form(id, handler) {
  document.getElementById(id).onsubmit = async event => {
    event.preventDefault();
    const element = event.currentTarget;
    const buttons = [...element.querySelectorAll('button')];
    const data = new FormData(element, event.submitter);
    buttons.forEach(button => button.disabled = true);
    status.textContent = '';
    try {
      await handler(data);
    } catch (error) {
      status.textContent = authError(error);
    } finally {
      buttons.forEach(button => button.disabled = false);
    }
  };
}
function authForm() {
  view.innerHTML = '<section><h2>手机验证码登录</h2><form id="phone-auth">' +
    input('中国大陆手机号','phone','tel','inputmode="numeric" placeholder="请输入 11 位手机号" autocomplete="tel-national"') +
    '<button type="submit">获取验证码</button></form><form id="phone-verify">' +
    input('短信验证码','otp','text','inputmode="numeric" maxlength="6" placeholder="请输入 6 位短信验证码" autocomplete="one-time-code"') +
    '<button type="submit">验证并进入</button></form><p>首次验证成功后，请设置姓名。</p></section>' +
    '<section><h2>已有邮箱账号</h2><form id="auth">' +
    input('邮箱', 'email', 'email', 'autocomplete="username"') +
    input('密码（至少 8 位）', 'password', 'password', 'minlength="8"') +
    '<button name="action" value="login">登录</button><button name="action" value="register">注册学生账号</button></form>' +
    '<p>教师先注册，再由管理员开通教师权限。</p></section>';
  form('auth', async data => {
    const credentials = {email:data.get('email').trim(), password:data.get('password')};
    if (data.get('action') === 'register') {
      const result = await checked(client.auth.signUp({...credentials,options:{emailRedirectTo:location.origin+location.pathname}}));
      if (!result.session) {
        status.textContent = '注册申请已提交。请去邮箱打开验证邮件（也检查垃圾箱），验证后点击登录，不要重复注册。';
        return;
      }
    } else await checked(client.auth.signInWithPassword(credentials));
    await refresh();
  });
  const send = document.getElementById('phone-auth');
  const verify = document.getElementById('phone-verify');
  const phone = send.elements.phone, otp = verify.elements.otp;
  const request = send.querySelector('button'), enter = verify.querySelector('button');
  const notice = document.createElement('p');
  notice.setAttribute('role','status');
  send.after(notice);
  let busy = false, until = 0, timer;
  try { until = Math.min(Number(sessionStorage.getItem('smsUntil')) || 0, Date.now()+60000); } catch {}
  function update(){
    clearTimeout(timer);
    if (!send.isConnected) return;
    const seconds = Math.ceil((until-Date.now())/1000);
    request.disabled = busy || seconds > 0;
    enter.disabled = busy;
    phone.readOnly = otp.readOnly = busy;
    request.textContent = seconds > 0 ? seconds+' 秒后可重发' : until ? '重新获取验证码' : '获取验证码';
    if (seconds > 0) timer = setTimeout(update, 1000);
  }
  update();
  phone.oninput = () => { otp.value=''; notice.textContent=''; };
  send.onsubmit = verify.onsubmit = async event => {
    event.preventDefault();
    const sending = event.currentTarget === send;
    if (busy || (sending && Date.now()<until)) return;
    const digits = phone.value.replace(/[\s()-]/g,'').replace(/^(?:\+?86|0086)(?=1\d{10}$)/,'');
    if (!/^1[3-9]\d{9}$/.test(digits)) { notice.textContent='请输入正确的 11 位中国大陆手机号。'; phone.focus(); return; }
    phone.value = digits;
    const number = '+86'+digits;
    const token = otp.value.trim();
    if (!sending && !/^\d{6}$/.test(token)) { notice.textContent='请输入短信中的 6 位数字。'; otp.focus(); return; }
    busy=true;
    update();
    status.textContent='';
    notice.textContent = sending ? '正在请求短信，请稍候…' : '正在验证…';
    try {
      if (sending) {
        await checked(client.auth.signInWithOtp({phone:number}));
        until=Date.now()+60000;
        try { sessionStorage.setItem('smsUntil',String(until)); } catch {}
        otp.value='';
        notice.textContent='已请求向尾号 '+digits.slice(-4)+' 发送短信。没收到请检查拦截记录，倒计时结束后可重发。';
      } else {
        await checked(client.auth.verifyOtp({phone:number,token,type:'sms'}));
        await refresh();
      }
    } catch(error) {
      const msg=String(error.message||'');
      const wait=msg.match(/after (\d+) seconds/i);
      if (wait) until=Date.now()+Number(wait[1])*1000;
      notice.textContent = wait || error.status===429 || /rate.limit/i.test(msg) ? '请求过于频繁，请稍后再试。'
        : /network|fetch|timeout/i.test(msg) ? '连接超时或网络异常。若已收到短信，可直接输入验证码。'
        : !sending && /expired|invalid|otp_disabled/i.test(msg) ? '验证码错误或已过期，请核对手机号和最新短信。'
        : sending ? '短信服务暂时无法发送，请稍后重试。' : '登录未完成，请稍后重试。';
    } finally { busy=false; update(); }
  };
}
async function refresh(legacy = false) {
closeDailyTraining();
  const version = ++renderVersion;
  view.replaceChildren();
  if (!client) {
    node('p', '在线服务等待配置。本机体验版仍可从上方返回打开。', view);
    return;
  }
  const { session } = await checked(client.auth.getSession());
  if (version !== renderVersion) return;
  if (!session) {authForm();return;}
  const id = session.user.id;
  const profile = await checked(client.from('profiles').select('id,name,role').eq('id',id).maybeSingle());
  if (version !== renderVersion) return;
  if (!profile) {
    view.innerHTML = '<section><h2>设置姓名</h2><form id="profile">' + input('显示姓名','name','text','maxlength="60"') + button('进入课堂') + '</form></section>';
    form('profile',async data=>{await checked(client.rpc('create_profile',{display_name:data.get('name')}));await refresh();});
    addLogout();
    return;
  }
  if (!legacy) {await openDaily(profile);return;}
const back=node('button','返回我的日常记录',view);back.onclick=()=>refresh();
  let relations, assignments, profiles, code;
  [relations,assignments,profiles,code] = await Promise.all([
    checked(client.from('classes').select('student_id,teacher_id')),
    checked(client.from('assignments').select('id,title,instructions,teacher_id,student_id,submissions(body),feedback(body)').order('created_at',{ascending:false})),
    checked(client.from('profiles').select('id,name')),
    profile.role==='teacher'?checked(client.rpc('my_teacher_code')):null,
  ]);
  if (version !== renderVersion) return;
  const names=new Map(profiles.map(person=>[person.id,person.name]));
  node('h2',profile.name+' · '+(profile.role==='teacher'?'教师':'学生'),view);
  addLogout();
  const connection=node('section','',view);
  if (profile.role==='teacher') {
    node('p','发给学生的教师代码',connection);
    node('code',code,connection);
    connection.insertAdjacentHTML('beforeend','<form id="assign"><label>学生<select name="student" required></select></label>'+input('作业标题','title','text','maxlength="120"')+'<label>要求<textarea name="instructions" required maxlength="4000"></textarea></label>'+button('布置作业')+'</form>');
    const students=relations.filter(r=>r.teacher_id===id);
    const select=connection.querySelector('select');
    for (const r of students) node('option',names.get(r.student_id)||'学生',select).value=r.student_id;
    if(!students.length){connection.querySelector('button').disabled=true;node('p','学生输入你的教师代码后会出现在这里。',connection);}
    form('assign',async data=>{
      await checked(client.from('assignments').insert({teacher_id:id,student_id:data.get('student'),title:data.get('title'),instructions:data.get('instructions')}));
      await refresh();
    });
  } else {
    connection.innerHTML='<form id="join">'+input('老师发给你的教师代码','code')+button('关联老师')+'</form>';
    form('join',async data=>{await checked(client.rpc('join_teacher',{code:data.get('code').trim()}));await refresh();});
    const teachers=relations.filter(r=>r.student_id===id).map(r=>names.get(r.teacher_id)).filter(Boolean);
    node('p',teachers.length?'已关联老师 · '+teachers.join('、'):'尚未关联老师',connection);
  }
  node('h2','作业',view);
  if (!assignments.length) node('p','暂无作业。',view);
  assignments.forEach(task => {
    const card=node('article','',view);
    node('h3',task.title,card);
    node('p',(profile.role==='teacher'?'学生 · '+names.get(task.student_id):'教师 · '+names.get(task.teacher_id)),card);
    node('p',task.instructions,card);
    const submission=task.submissions?.body, feedback=task.feedback?.body;
    if(submission)node('p','提交内容 · '+submission,card);
    if(feedback)node('p','教师点评 · '+feedback,card);
    const studentCanSubmit=profile.role==='student'&&!submission;
    const teacherCanComment=profile.role==='teacher'&&submission&&!feedback;
    if(studentCanSubmit||teacherCanComment){
      const formId='task-'+task.id;
      card.insertAdjacentHTML('beforeend','<form id="'+formId+'"><label>'+(studentCanSubmit?'练习结果或作品链接':'点评')+'<textarea name="body" required maxlength="5000"></textarea></label>'+button(studentCanSubmit?'提交作业':'发布点评')+'</form>');
      form(formId,async data=>{
        await checked(client.from(studentCanSubmit?'submissions':'feedback').insert({assignment_id:task.id,body:data.get('body')}));
        await refresh();
      });
    }
  });
}
function addLogout(){
  const logout=node('button','退出登录',view);
  logout.onclick=async()=>{
    ++renderVersion;
    view.replaceChildren();
    try{await checked(client.auth.signOut());await refresh();}
    catch(error){status.textContent='退出未完成。'+error.message;}
  };
}
window.addEventListener('load',()=>refresh().catch(error=>{status.textContent='暂时无法打开学习记录。'+error.message;}));
