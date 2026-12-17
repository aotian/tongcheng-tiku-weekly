import test from 'node:test';
import assert from 'node:assert/strict';
import { vocabularyTools } from '../lib/vocab.js';
test('词表按教师隔离、只提交一次、回读顺序',async()=>{
 let userId='A',calls=0;
 const [preview,submit]=vocabularyTools({requireTeacher:async()=>({userId})},{},async({body})=>{
   calls++;assert.equal(body.wordsText,'go unnoticed\t遭到忽视');
   return {success:true,draft:{id:'demo',submitter_id:userId,review_status:'submitted',words:args.words}};
 });
 const args={title:'English',grade:'高中',unit:'U1',words:[{word:'go unnoticed',meaning:'遭到忽视'}]};
 for(const words of [[],[...args.words,...args.words],[{word:'a',meaning:''}]])assert.equal((await preview.execute({...args,words})).ok,false);
 const {previewId}=await preview.execute(args);
 const send=confirm=>submit.execute({previewId,confirm});
 assert.equal((await send(false)).ok,false);userId='B';assert.equal((await send(true)).ok,false);userId='A';
 assert.equal(calls,0);
 const results=await Promise.all([send(true),send(true)]);
 assert.equal(results.filter(x=>x.ok).length,1);assert.equal(calls,1);
});
