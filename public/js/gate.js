const gatePage = {
  catalogue:null, activeQuestions:[], answers:{}, mockNumber:null, startedAt:0, timer:null, seconds:0,
  async init(){
    if(window.auth && auth.getToken()) { try { await auth.checkSession(); } catch(e) {} }
    const r=await fetch('/api/gate/catalogue'); const d=await r.json(); if(!d.success)return;
    this.catalogue=d; this.renderCatalogue();
    const adminPanel=document.getElementById('gate-admin-panel');
    if(adminPanel && window.auth && auth.getToken() && window.app && app.user && app.user.role==='admin') adminPanel.hidden=false;
  },
  renderCatalogue(){
    const subjects=document.getElementById('gate-subjects');
    subjects.innerHTML=this.catalogue.subjects.map(s=>'<article class="gate-card"><b>'+this.escape(s.subject)+'</b><p>'+s.questionCount+' questions available</p><button '+(s.questionCount?'':'disabled')+' onclick="gatePage.openPractice('+JSON.stringify(s.subject).replace(/"/g,'&quot;')+')">Practice questions</button></article>').join('');
    const mocks=document.getElementById('gate-mocks');
    mocks.innerHTML=this.catalogue.mocks.map(m=>'<article class="gate-card"><b>Mock Test '+m.number+'</b><p>'+m.questionCount+' questions uploaded</p><button '+(m.questionCount?'':'disabled')+' onclick="gatePage.openMock('+m.number+')">Start mock</button></article>').join('');
  },
  escape(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));},
  async openPractice(subject){
    if(!auth.getToken()){location.href='/#login';return;}
    const r=await fetch('/api/gate/practice/'+encodeURIComponent(subject),{headers:{Authorization:'Bearer '+auth.getToken()}});const d=await r.json();
    if(!d.success){alert(d.message||'Unable to load');return;}this.renderQuestions(d.questions,'Practice: '+subject,false);
  },
  async openMock(number){
    if(!auth.getToken()){location.href='/#login';return;}
    const r=await fetch('/api/gate/mock/'+number,{headers:{Authorization:'Bearer '+auth.getToken()}});const d=await r.json();
    if(!d.success){alert(d.message||'Unable to load');return;}if(!d.mock.questions.length){alert('Questions are not uploaded yet.');return;}
    this.mockNumber=number;this.renderQuestions(d.mock.questions,d.mock.title,true);
  },
  renderQuestions(questions,title,isMock){
    this.activeQuestions=questions;this.answers={};this.startedAt=Date.now();
    const area=document.getElementById('gate-test-area');area.hidden=false;
    document.getElementById('gate-test-title').textContent=title;
    document.getElementById('gate-question-list').innerHTML=questions.map((q,i)=>'<div class="gate-question"><h3>Q'+(i+1)+'. '+this.escape(q.question)+'</h3><small>'+this.escape(q.subject)+' / '+this.escape(q.topic)+' · '+q.marks+' mark(s)</small><div>'+q.options.map((o,j)=>'<label><input type="radio" name="gq'+i+'" value="'+this.escape(o)+'" onchange="gatePage.answers['+JSON.stringify(q.id)+']=this.value"> '+this.escape(o)+'</label>').join('')+'</div></div>').join('');
    area.scrollIntoView({behavior:'smooth'});
    document.getElementById('gate-submit').hidden=!isMock;
  },
  async submitMock(){
    if(!confirm('Submit this mock test?'))return;
    const payload={answers:this.answers,timeTakenSeconds:Math.floor((Date.now()-this.startedAt)/1000)};
    const r=await fetch('/api/gate/mock/'+this.mockNumber+'/submit',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+auth.getToken()},body:JSON.stringify(payload)});
    const d=await r.json();if(!d.success){alert(d.message||'Submission failed');return;}
    alert('Mock '+d.result.mockNumber+' result\nScore: '+d.result.score+'/'+d.result.totalMarks+'\nCorrect: '+d.result.correct+' | Incorrect: '+d.result.incorrect+' | Skipped: '+d.result.skipped);
    this.init();document.getElementById('gate-test-area').hidden=true;
  },
  async importQuestions(){
    let data;try{data=JSON.parse(document.getElementById('gate-json-import').value);}catch(e){alert('Invalid JSON format');return;}
    const r=await fetch('/api/gate/admin/questions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+auth.getToken()},body:JSON.stringify({questions:Array.isArray(data)?data:data.questions})});
    const d=await r.json();alert(d.success?'Imported '+d.importedCount+' questions':(d.message||'Import failed'));if(d.success){document.getElementById('gate-json-import').value='';this.init();}
  }
};
document.addEventListener('DOMContentLoaded',()=>gatePage.init());
