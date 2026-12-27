import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {onePage} from '../lib/one-page.js';
import {markup,renderPng} from '../lib/one-page-render.js';
import {diagram} from '../lib/mistake-media.js';
import {panelReviews} from '../lib/mistake-reports.js';
import {createTools} from '../lib/tools.js';

const samples={
  math:{
    title:'数学',grade:'八年级',edition:'沪教版 · 期末复习',score:'86',total:'100',
    focus:'先找直角，再定斜边',detail:'勾股定理、二次根式与面积换算',
    rows:[['一次函数','用两个点确定斜率与截距'],['整式乘法','按项相乘，再合并同类项'],['分式方程','先找最简公分母，解后验根'],['勾股定理','找准斜边，列出三边平方关系'],['二次根式','先提取完全平方因数'],['三角形面积','选定底，再找对应的高'],['平行四边形','利用对边平行寻找等角'],['概率初步','列表并数出所有等可能结果']],
    stem:'直角三角形 ABC 中，∠A = 90°，AB = 6，AC = 3。求斜边 BC 的长和三角形的面积。',
    idea:'$BC^2=6^2+3^2=45$，所以 $BC=3\\sqrt{5}$。面积为 $\\frac{1}{2} \\times 6 \\times 3=9$。',
    missed:'把直角边当作了斜边，平方相加时选错了边。',
    observation:'能列出面积算式。遇到方向不同的三角形，先圈出直角，再找它对面的边，最后列式计算就更稳妥了。',
    training:'先画图，再列式',plan:'把三角形转两个方向，各算一次斜边。最后用面积公式验算。'
  },
  english:{
    title:'英语',grade:'七年级',edition:'上海版（五四学制） · 河流与山脉',
    focus:'先看空格的位置',detail:'词性判断、词形转换与上下文信号',
    rows:[['冠词','判断是否特指，再选冠词'],['数量表达','区分具体数字和概数'],['动词搭配','记住 can’t help doing'],['词形转换','从 the 和 of 判断空格词性'],['最高级','圈出比较范围'],['主谓一致','先找主语，再定谓语形式'],['目的状语','用 to do 说明目的'],['感叹句','找到中心词，再选 What 或 How']],
    stem:'The ___ (long) of the Yellow River is about 5,464 kilometres. 用括号内单词的适当形式填空。',
    idea:'the 和 of 之间需要名词。long 是形容词，表示长度的名词是 length。',
    missed:'看到河流就联想到比较长短，写成了 longest。句子里没有比较范围，先看空格两边的词就能排除最高级。',
    observation:'固定搭配记得牢。做词形转换时，先说一遍空格要填哪类词，再决定词尾怎么变。',
    training:'每天两组词形对照',plan:'先练 long 与 length，再练 high 与 height。隔天换句子复查。'
  },
  it:{
    title:'信息科技',grade:'六年级',edition:'沪科版 · 算法与程序设计',score:'45',total:'50',
    focus:'跟踪循环的最后一次',detail:'循环范围、条件判断与变量更新',
    rows:[['数据表示','分清字符与数值'],['顺序结构','依执行顺序标出变量值'],['逻辑表达式','分别判断每个条件的真假'],['循环边界','写出首项、末项和步长'],['累加器','先初始化，再逐次记录和'],['分支选择','代入边界两侧的值'],['列表索引','从下标 0 开始标号'],['程序调试','用小规模数据逐行验证']],
    stem:'令 s = 0。执行 for i in range(1, 6, 2) 时，每轮执行 s = s + i。循环结束后，s 是多少？',
    idea:'从 1 开始，每次加 2，在 6 之前停止。i 依次取 1、3、5，s 依次变成 1、4、9。',
    missed:'漏掉了 i = 5 这一轮。结束值 6 不参与循环，但 5 仍然小于 6，需要把它加进去。',
    observation:'能跟踪变量的前两次变化。判断循环什么时候结束，还需要把最后一次满足条件的值写出来。',
    training:'画一张变量表',plan:'分别把结束值改成 5 和 7，先写出每轮的值，再运行程序验证。'
  }
};

async function fixture(t,subject){
  const root=mkdtempSync(join(tmpdir(),'one-page-test-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const reportId=randomUUID();
  const service={requireTeacher:async()=>({userId:'test'}),paperIntake:{store:{userDir:()=>root}}};
  const s=samples[subject],rows=s.rows.map(([topic,method],i)=>({topic,method,numbers:[String(i*2+1),String(i*2+2)],status:i===3?'先补':[4,5].includes(i)?'后补':'稳定'}));
  const questions=rows.flatMap(r=>r.numbers.map(number=>({number,topic:r.topic,
    verdict:r.status!=='稳定'&&+number%2?'错':'对',stem:s.stem,steps:[s.idea],location:s.missed})));
  const record={revision:randomUUID(),subject,grade:s.grade,questions,pending:[],exercises:[],
    title:'学校和考号不得带出',studentName:'合成姓名',media:{'original:7':[{inline:'禁止原卷照片'}]}};
  if(subject==='math')record.media['diagram:7']=[await diagram({
    points:{A:[0,0],B:[6,0],C:[0,3]},polygons:[['A','B','C']],segments:[['A','B'],['B','C'],['C','A']]},s.stem)];
  if(subject==='math')record.media['diagram:7'][0].url='https://teach.tongchengweilai.com/files/test/diagram.png';
  mkdirSync(join(root,'mistakes'));
  const file=join(root,'mistakes',reportId+'.json');
  writeFileSync(file,JSON.stringify(record));
  const tool=createTools(service).find(x=>x.name==='tiku_weekly_one_page');
  const initial=await tool.execute({reportId});
  assert.equal(initial.draft.score,'');
  assert.equal(initial.draft.name,undefined);
  assert.equal(initial.draft.number,'7');
  const draft={...initial.draft,date:'2026-12-26',rows};
  for(const k of Object.keys(draft))if(k!=='rows'&&k in s)draft[k]=s[k];
  const args={reportId,revision:initial.revision,editId:null,draft};
  const approve=async()=>{
    await panelReviews(service,{reportId,revision:initial.revision,approve:true});
    const info=await onePage(service,{reportId});
    assert.equal(info.draft.edition,s.edition);
    return {...args,draft:info.draft,editId:info.editId,revision:info.revision,confirm:true};
  };
  return {args,root,file,service,record,tool,approve};
}

for(const subject of Object.keys(samples))test('单页草稿与隐私 '+subject,async t=>{
  const {service,record,tool,args,approve}=await fixture(t,subject);
  const html=markup({...args.draft,subject:samples[subject].title},record.media['diagram:7']?.[0]?.inline);
  assert.doesNotMatch(html,/合成姓名|禁止原卷照片|考号/);
  assert.equal(html.includes('本次得分'),subject!=='english');
  assert.equal(html.includes('alt="报告示意图"'),subject==='math');
  await assert.rejects(onePage(service,{...args,confirm:true},true),{code:'REVIEW_REQUIRED'});
  await assert.rejects(onePage(service,{...args,draft:{...args.draft,name:'测试'}}),/仅限老师/);
  await assert.rejects(onePage(service,{...args,draft:{...args.draft,observation:'某某中学'}}),/删除/);
  await assert.rejects(onePage(service,{...args,draft:{...args.draft,rows:[...args.draft.rows,args.draft.rows[0]]}}),/8 行/);
  const saved=await tool.execute(args);
  assert.equal(saved.ok,true);
  const approved=await approve();
  await assert.rejects(onePage(service,{...args,editId:saved.editId,confirm:true},true),/更新/);
  if(!process.env.TC_TEST_REVIEW_SCREENSHOT)return;
  const result=await onePage(service,approved,true);
  const bytes=readFileSync(result.pngPath);
  assert.equal(bytes.readUInt32BE(16),2160);assert.equal(bytes.readUInt32BE(20),3330);
  assert.equal((await tool.execute({reportId:args.reportId})).pngPath,result.pngPath);
  if(process.env.ONE_PAGE_OUTPUT){
    mkdirSync(process.env.ONE_PAGE_OUTPUT,{recursive:true});
    copyFileSync(result.pngPath,join(process.env.ONE_PAGE_OUTPUT,samples[subject].title+'.png'));
  }
});
for(const count of [7,8])test('数学一页版 '+count+' 行知识地图与 45 字学习观察',async t=>{
  const {args,record}=await fixture(t,'math');
  const d={...args.draft,subject:'数学',rows:args.draft.rows.slice(0,count)};
  const image=record.media['diagram:7'][0].inline;
  assert.equal([...d.observation].length,45);
  const html=markup(d,image);
  assert.equal((html.match(/<tr class=/g)||[]).length,count);
  assert.match(html,/\.bt\{height:196px\}/);
  assert.match(html,/\.st\{height:133px\}/);
  if(!process.env.TC_TEST_REVIEW_SCREENSHOT)return;
  const png=await renderPng(d,image);
  assert.equal(png.readUInt32BE(16),2160);
  assert.equal(png.readUInt32BE(20),3330);
  if(process.env.ONE_PAGE_OUTPUT){
    mkdirSync(process.env.ONE_PAGE_OUTPUT,{recursive:true});
    writeFileSync(join(process.env.ONE_PAGE_OUTPUT,'数学-'+count+'行.png'),png);
  }
  if(count===7)await assert.rejects(renderPng({...d,observation:d.observation.repeat(6)},image),/精简/);
});
if(process.env.TC_TEST_REVIEW_SCREENSHOT)test('拒绝超长内容及错误公式',async t=>{
  const {args}=await fixture(t,'it');
  const d={...args.draft,subject:'信息科技'};
  await assert.rejects(renderPng({...d,idea:'过长'.repeat(256)}),/精简/);
  await assert.rejects(renderPng({...d,idea:'$\\sqrt{$'}),/公式/);
});

test('信息科技从匹配后的保存通道进入一页版，不能越权确认或写回',async t=>{
  const {startReport,reportTool}=await import('../lib/mistake-reports.js');
  const {service}=await fixture(t,'it');
  const reportId=startReport(service,'test',[],[{name:'循环边界',isLeaf:true}],[],JSON.stringify(['c','s','it']));
  const record={subject:'it',grade:'六年级',pending:[],questions:[{
    number:'3',topic:'循环边界',plainTopic:'循环执行多少次',verdict:'错',
    stem:'range(3) 中有几个数？',original:'2',correction:'无',answer:'3',
    verification:'枚举得到零、一、二共三个数。',steps:['列出从 0 开始的数。','依次计数。'],
    location:'遗漏起点 0。',causes:['概念不清'],studentTip:'先写起点再数一次。'
  }],exercises:[4,5].map(n=>({forQuestion:'3',topic:'循环边界',source:'自拟',
    prompt:'请问 range('+n+') 中包含几个整数？',answer:String(n)}))};
  assert.ok((await reportTool(service,'save',{reportId,record})).ok);
  assert.equal((await onePage(service,{reportId})).subject,'信息科技');
  await assert.rejects(onePage(service,{reportId,confirm:true}),/仅教师面板/);
  await assert.rejects(reportTool(service,'push',{reportId}),/本机讲评/);
});
