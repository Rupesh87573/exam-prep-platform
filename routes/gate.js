const express = require('express');
const router = express.Router();
const GateQuestion = require('../models/GateQuestion');
const GateResult = require('../models/GateResult');
const { protect, adminOnly } = require('../middleware/auth');

const SUBJECTS = ['Engineering Mathematics','Digital Logic','Computer Organization and Architecture','Programming and Data Structures','Algorithms','Theory of Computation','Compiler Design','Operating Systems','Databases','Computer Networks','General Aptitude'];

// Public catalogue only exposes counts and mock availability; questions require login.
router.get('/catalogue', async (req, res) => {
  try {
    const subjects = await Promise.all(SUBJECTS.map(async subject => ({
      subject,
      questionCount: await GateQuestion.countDocuments({ subject, questionType: 'practice' })
    })));
    const mocks = await Promise.all(Array.from({length:10}, async (_,i) => ({
      number:i+1, questionCount:await GateQuestion.countDocuments({questionType:'mock',mockNumber:i+1})
    })));
    res.json({success:true,subjects,mocks});
  } catch(e) { res.status(500).json({success:false,message:'Could not load GATE catalogue'}); }
});

router.get('/practice/:subject', protect, async (req,res) => {
  try {
    const subject = decodeURIComponent(req.params.subject);
    const questions = await GateQuestion.find({subject,questionType:'practice'}).sort({createdAt:1});
    res.json({success:true,questions:questions.map(q=>({id:q._id,subject:q.subject,topic:q.topic,question:q.question,options:q.options,marks:q.marks}))});
  } catch(e) { res.status(500).json({success:false,message:'Could not load practice questions'}); }
});

router.post('/practice/:subject/submit', protect, async (req,res) => {
  try {
    const subject=decodeURIComponent(req.params.subject), answers=req.body.answers||{};
    const questions=await GateQuestion.find({subject,questionType:'practice'}).sort({createdAt:1});
    if(!questions.length) return res.status(400).json({success:false,message:'No practice questions available'});
    let correct=0,incorrect=0,skipped=0,score=0;
    const review=questions.map(q=>{
      const selected=String(answers[q._id]||'').trim();
      const isCorrect=!!selected && selected.toLowerCase()===q.answer.trim().toLowerCase();
      if(!selected) skipped++; else if(isCorrect){correct++;score+=q.marks;} else {incorrect++;score-=q.negativeMarks;}
      return {id:q._id,question:q.question,options:q.options,selected,answer:q.answer,explanation:q.explanation,isCorrect};
    });
    res.json({success:true,result:{score:Math.round(score*100)/100,totalQuestions:questions.length,correct,incorrect,skipped,review}});
  } catch(e){res.status(500).json({success:false,message:'Could not grade practice set'});}
});

router.get('/mock/:number', protect, async (req,res) => {
  try {
    const number = Number(req.params.number);
    if(!Number.isInteger(number)||number<1||number>10) return res.status(400).json({success:false,message:'Invalid mock number'});
    const questions = await GateQuestion.find({questionType:'mock',mockNumber:number}).sort({createdAt:1});
    res.json({success:true,mock:{number,title:'GATE CS Mock Test '+number,questions:questions.map(q=>({id:q._id,subject:q.subject,topic:q.topic,question:q.question,options:q.options,marks:q.marks,negativeMarks:q.negativeMarks}))}});
  } catch(e) { res.status(500).json({success:false,message:'Could not load mock test'}); }
});

router.post('/mock/:number/submit', protect, async (req,res) => {
  try {
    const number=Number(req.params.number), answers=req.body.answers||{}, timeTakenSeconds=Number(req.body.timeTakenSeconds)||0;
    if(!Number.isInteger(number)||number<1||number>10) return res.status(400).json({success:false,message:'Invalid mock number'});
    const questions=await GateQuestion.find({questionType:'mock',mockNumber:number});
    if(!questions.length) return res.status(400).json({success:false,message:'This mock test has no questions yet'});
    let score=0,correct=0,incorrect=0,skipped=0,totalMarks=0;
    questions.forEach(q=>{totalMarks+=q.marks;const a=String(answers[q._id]||'').trim().toUpperCase();if(!a){skipped++;}else if(a===q.answer.trim().toUpperCase()){correct++;score+=q.marks;}else{incorrect++;score-=q.negativeMarks;}});
    score=Math.round(score*100)/100;
    const result=await GateResult.create({userId:req.user._id,mockNumber:number,score,totalMarks,correct,incorrect,skipped,timeTakenSeconds,answers});
    res.json({success:true,result:{id:result._id,mockNumber:number,score,totalMarks,correct,incorrect,skipped,timeTakenSeconds}});
  } catch(e) { res.status(500).json({success:false,message:'Could not grade GATE mock test'}); }
});

router.get('/results', protect, async (req,res) => {
  try {
    const query=req.user.role==='admin'?{}:{userId:req.user._id};
    const results=await GateResult.find(query).sort({attemptedAt:-1}).limit(100).populate('userId','name');
    res.json({success:true,results});
  } catch(e) { res.status(500).json({success:false,message:'Could not load GATE results'}); }
});

// Admin-only JSON bulk import. Each item: {subject,topic,question,options,answer,explanation?,type:'practice'|'mock',mockNumber?,marks?,negativeMarks?}
router.post('/admin/questions', protect, adminOnly, async (req,res) => {
  try {
    const rows=req.body.questions;
    if(!Array.isArray(rows)||!rows.length) return res.status(400).json({success:false,message:'Provide a non-empty questions array'});
    if(rows.length>1000) return res.status(400).json({success:false,message:'Maximum 1000 questions per upload'});
    const docs=[];
    for(const [i,row] of rows.entries()){
      const type=row.type==='mock'?'mock':'practice';
      if(!row.subject||!row.topic||!row.question||!row.answer) return res.status(400).json({success:false,message:'Missing subject, topic, question or answer at row '+(i+1)});
      if(!Array.isArray(row.options)||row.options.length<2) return res.status(400).json({success:false,message:'Each question needs at least two options at row '+(i+1)});
      if(type==='mock'&&(!Number.isInteger(Number(row.mockNumber))||Number(row.mockNumber)<1||Number(row.mockNumber)>10)) return res.status(400).json({success:false,message:'Mock questions need mockNumber from 1 to 10 at row '+(i+1)});
      docs.push({subject:String(row.subject).trim(),topic:String(row.topic).trim(),question:String(row.question),options:row.options.map(String),answer:String(row.answer).trim().toUpperCase(),explanation:String(row.explanation||''),questionType:type,mockNumber:type==='mock'?Number(row.mockNumber):null,marks:Number(row.marks)||1,negativeMarks:row.negativeMarks===undefined?0.33:Number(row.negativeMarks)});
    }
    const inserted=await GateQuestion.insertMany(docs);
    res.status(201).json({success:true,importedCount:inserted.length});
  } catch(e) { res.status(500).json({success:false,message:'Could not import GATE questions'}); }
});

router.delete('/admin/questions/:id', protect, adminOnly, async(req,res)=>{
  try{const q=await GateQuestion.findByIdAndDelete(req.params.id);if(!q)return res.status(404).json({success:false,message:'Question not found'});res.json({success:true});}
  catch(e){res.status(500).json({success:false,message:'Could not delete question'});}
});
module.exports=router;
