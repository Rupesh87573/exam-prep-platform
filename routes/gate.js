const express=require('express');
const router=express.Router();
const GateQuestion=require('../models/GateQuestion');
const GateResult=require('../models/GateResult');
const {protect,adminOnly}=require('../middleware/auth');
const SUBJECTS=['Engineering Mathematics','Digital Logic','Computer Organization and Architecture','Programming and Data Structures','Algorithms','Theory of Computation','Compiler Design','Operating Systems','Databases','Computer Networks','General Aptitude'];
const publicQuestion=q=>({id:q._id,subject:q.subject,topic:q.topic,question:q.question,questionFormat:q.questionFormat||'MCQ',options:q.options,marks:q.marks,negativeMarks:q.negativeMarks,notesUrl:q.notesUrl});
const same=(a,b)=>String(a??'').trim().toLowerCase()===String(b??'').trim().toLowerCase();
function isCorrect(q,raw){
 const fmt=q.questionFormat||'MCQ';
 if(raw===undefined||raw===null||raw===''||(Array.isArray(raw)&&!raw.length))return null;
 if(fmt==='MSQ'){
  const got=(Array.isArray(raw)?raw:String(raw).split(',')).map(x=>String(x).trim().toLowerCase()).sort();
  const key=String(q.answer).split('|').map(x=>x.trim().toLowerCase()).sort();
  return got.length===key.length&&got.every((x,i)=>x===key[i]);
 }
 return same(raw,q.answer);
}
router.get('/catalogue',async(req,res)=>{
 try{
  const subjects=await Promise.all(SUBJECTS.map(async subject=>{
   const rows=await GateQuestion.aggregate([{$match:{subject,questionType:'practice'}},{$group:{_id:'$topic',total:{$sum:1},mcq:{$sum:{$cond:[{$eq:['$questionFormat','MCQ']},1,0]}},msq:{$sum:{$cond:[{$eq:['$questionFormat','MSQ']},1,0]}},nat:{$sum:{$cond:[{$eq:['$questionFormat','NAT']},1,0]}}}},{$sort:{_id:1}}]);
   return {subject,questionCount:rows.reduce((n,x)=>n+x.total,0),chapters:rows.map(x=>({topic:x._id,questionCount:x.total,mcq:x.mcq,msq:x.msq,nat:x.nat,ready:x.mcq>=30&&x.msq>=10&&x.nat>=10}))};
  }));
  const mocks=await Promise.all(Array.from({length:10},async(_,i)=>{const number=i+1;const questionCount=await GateQuestion.countDocuments({questionType:'mock',mockNumber:number});return {number,questionCount,ready:questionCount===65};}));
  res.json({success:true,subjects,mocks,chapterTarget:{total:50,MCQ:30,MSQ:10,NAT:10},mockSpec:{questions:65,minutes:180,totalMarks:100}});
 }catch(e){res.status(500).json({success:false,message:'Could not load GATE catalogue'});}
});
router.get('/practice/:subject',protect,async(req,res)=>{
 try{
  const subject=decodeURIComponent(req.params.subject),topic=String(req.query.topic||'').trim();
  if(!topic)return res.status(400).json({success:false,message:'Chapter/topic is required'});
  const questions=await GateQuestion.find({subject,topic,questionType:'practice'}).sort({createdAt:1});
  res.json({success:true,questions:questions.map(publicQuestion)});
 }catch(e){res.status(500).json({success:false,message:'Could not load practice questions'});}
});
router.post('/practice/:subject/submit',protect,async(req,res)=>{
 try{
  const subject=decodeURIComponent(req.params.subject),topic=String(req.body.topic||'').trim(),answers=req.body.answers||{};
  const questions=await GateQuestion.find({subject,topic,questionType:'practice'}).sort({createdAt:1});
  if(questions.length!==50)return res.status(400).json({success:false,message:'This chapter needs exactly 50 uploaded questions (30 MCQ, 10 MSQ, 10 NAT) before practice can be submitted.'});
  let correct=0,incorrect=0,skipped=0,score=0;
  const review=questions.map(q=>{const raw=answers[q._id];const status=isCorrect(q,raw);if(status===null)skipped++;else if(status){correct++;score+=q.marks;}else{incorrect++;score-=q.negativeMarks;}return {id:q._id,question:q.question,questionFormat:q.questionFormat,options:q.options,selected:raw??'',answer:q.answer,explanation:q.explanation,isCorrect:status};});
  res.json({success:true,result:{score:Math.round(score*100)/100,totalQuestions:50,correct,incorrect,skipped,review}});
 }catch(e){res.status(500).json({success:false,message:'Could not grade practice set'});}
});
router.get('/mock/:number',protect,async(req,res)=>{
 try{const number=Number(req.params.number);if(!Number.isInteger(number)||number<1||number>10)return res.status(400).json({success:false,message:'Invalid mock number'});
 const questions=await GateQuestion.find({questionType:'mock',mockNumber:number}).sort({createdAt:1});
 if(questions.length!==65)return res.status(400).json({success:false,message:'Mock '+number+' is not ready. Admin must upload exactly 65 questions.'});
 res.json({success:true,mock:{number,title:'GATE CS Mock Test '+number,durationSeconds:10800,totalMarks:100,questions:questions.map(publicQuestion)}});
 }catch(e){res.status(500).json({success:false,message:'Could not load mock test'});}
});
router.post('/mock/:number/submit',protect,async(req,res)=>{
 try{const number=Number(req.params.number),answers=req.body.answers||{},timeTakenSeconds=Math.min(10800,Math.max(0,Number(req.body.timeTakenSeconds)||0));
 if(!Number.isInteger(number)||number<1||number>10)return res.status(400).json({success:false,message:'Invalid mock number'});
 const questions=await GateQuestion.find({questionType:'mock',mockNumber:number}).sort({createdAt:1});
 if(questions.length!==65)return res.status(400).json({success:false,message:'This mock must contain exactly 65 questions.'});
 let score=0,correct=0,incorrect=0,skipped=0,totalMarks=0;
 questions.forEach(q=>{totalMarks+=q.marks;const status=isCorrect(q,answers[q._id]);if(status===null)skipped++;else if(status){correct++;score+=q.marks;}else{incorrect++;score-=q.negativeMarks;}});
 score=Math.round(score*100)/100;
 const result=await GateResult.create({userId:req.user._id,mockNumber:number,score,totalMarks,correct,incorrect,skipped,timeTakenSeconds,answers});
 res.json({success:true,result:{id:result._id,mockNumber:number,score,totalMarks,correct,incorrect,skipped,timeTakenSeconds}});
 }catch(e){res.status(500).json({success:false,message:'Could not grade GATE mock test'});}
});
router.get('/results',protect,async(req,res)=>{try{const query=req.user.role==='admin'?{}:{userId:req.user._id};const results=await GateResult.find(query).sort({attemptedAt:-1}).limit(100).populate('userId','name');res.json({success:true,results});}catch(e){res.status(500).json({success:false,message:'Could not load GATE results'});}});
router.post('/admin/questions',protect,adminOnly,async(req,res)=>{
 try{const rows=req.body.questions;if(!Array.isArray(rows)||!rows.length)return res.status(400).json({success:false,message:'Provide a non-empty questions array'});if(rows.length>1000)return res.status(400).json({success:false,message:'Maximum 1000 questions per upload'});
 const docs=[];for(const [i,row] of rows.entries()){
  const type=row.type==='mock'?'mock':'practice',format=String(row.questionFormat||row.format||'MCQ').toUpperCase();
  if(!['MCQ','MSQ','NAT'].includes(format))return res.status(400).json({success:false,message:'Invalid format at row '+(i+1)});
  if(!row.subject||!row.topic||!row.question||row.answer===undefined||row.answer===null||row.answer==='')return res.status(400).json({success:false,message:'Missing subject, topic, question or answer at row '+(i+1)});
  const options=Array.isArray(row.options)?row.options.map(String):[];
  if(format!=='NAT'&&options.length<2)return res.status(400).json({success:false,message:'MCQ/MSQ need at least two options at row '+(i+1)});
  if(type==='mock'&&(!Number.isInteger(Number(row.mockNumber))||Number(row.mockNumber)<1||Number(row.mockNumber)>10))return res.status(400).json({success:false,message:'Mock questions need mockNumber 1 to 10 at row '+(i+1)});
  const answer=format==='MSQ'?(Array.isArray(row.answer)?row.answer.join('|'):String(row.answer).replace(/,/g,'|')):String(row.answer);
  docs.push({subject:String(row.subject).trim(),topic:String(row.topic).trim(),question:String(row.question),questionFormat:format,options,answer:answer.trim(),explanation:String(row.explanation||''),notesUrl:String(row.notesUrl||''),questionType:type,mockNumber:type==='mock'?Number(row.mockNumber):null,marks:Number(row.marks)||1,negativeMarks:format==='MCQ'&&row.negativeMarks!==undefined?Number(row.negativeMarks):0});
 }
 const inserted=await GateQuestion.insertMany(docs);res.status(201).json({success:true,importedCount:inserted.length});
 }catch(e){res.status(500).json({success:false,message:'Could not import GATE questions'});}
});
router.delete('/admin/questions/:id',protect,adminOnly,async(req,res)=>{try{const q=await GateQuestion.findByIdAndDelete(req.params.id);if(!q)return res.status(404).json({success:false,message:'Question not found'});res.json({success:true});}catch(e){res.status(500).json({success:false,message:'Could not delete question'});}});
module.exports=router;
