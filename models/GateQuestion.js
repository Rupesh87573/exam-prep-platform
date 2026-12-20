const mongoose = require('mongoose');
const GateQuestionSchema = new mongoose.Schema({
  subject:{type:String,required:true,trim:true,index:true},
  topic:{type:String,required:true,trim:true,index:true},
  question:{type:String,required:true},
  questionFormat:{type:String,enum:['MCQ','MSQ','NAT'],default:'MCQ',index:true},
  options:{type:[String],default:[]},
  answer:{type:String,required:true},
  explanation:{type:String,default:''},
  notesUrl:{type:String,default:''},
  questionType:{type:String,enum:['practice','mock'],default:'practice',index:true},
  mockNumber:{type:Number,min:1,max:10,default:null,index:true},
  marks:{type:Number,enum:[1,2],default:1},
  negativeMarks:{type:Number,default:0}
},{timestamps:true});
module.exports=mongoose.model('GateQuestion',GateQuestionSchema);
