// Synthetic exercise data. Correct-item numbers are supplied; their original stems were not.
const rows=[
 ["II-4","完形选择","固定搭配","读懂固定说法","The lake was so beautiful that many people can't help ___4___ photos.","A. take","C. taking",["固定搭配"],["can't help"],"can't help doing sth. 是“忍不住做某事”。","can't help doing（忍不住做）与 went there to do（去那里为了做）用途不同。","先比较选项中 take 的形式差异，再回原句找信号词 can't help，试着接上 doing。"],
 ["III-2","选词填空","形容词最高级","比较一组事物时选对词形","The ___2___ river in the world is the Nile.","F. bad","B. longest",["上下文信号"],["The","in the world"],"the 和 in the world 共同提示在整个范围内比较。","the + 最高级 + in / of… 是常见结构。","先给词框逐词标词性，再看空格前后的 the 和 in the world，排除不表示最高级的词。"],
 ["III-3","选词填空","词性判断","看空格前后选对词","This can be good for farmland. But it is ___3___ if a river floods your house.","D. falls","F. bad",["词性判断"],["But","is"],"is 后接形容词；But 提示转折，房屋被淹是坏事。","falls 是动作，bad 描述情况。","先给词框标词性，再看 is 后的结构和 But 的转折，排除动词干扰。"],
 ["IV-3","词形转换","形容词变名词","看空格位置判断该填哪类词","The (long) of the Yellow River is about 5,464 kilometres.","longest","length",["词性判断"],["The","of"],"the 与 of 中间需要名词，long 对应的名词是 length。","long → length；high → height；deep → depth。","先判 the 和 of 之间的空格词性，再核对 length 的后缀和拼写。"],
 ["IV-4","词形转换","名词变形容词","从词尾判断怎样形容事物","Her words were very (influence) and changed my decision.","influent","influential",["构词法"],["very"],"very 修饰形容词，表示有影响力的词为 influential。","influence 是名词或动词，influential 是形容词。","先用 very 判断空格词性，再核对形容词后缀和 influential 的拼写。"],
 ["V-1","句型转换","感叹句","感叹时选择合适的开头","They had truly pleasant trips to West Lake.（改为感叹句）","How pleasant trips they had to West Lake","What pleasant trips they had to West Lake!",["句型规则"],["pleasant trips"],"感叹的中心是复数名词 trips，前有形容词 pleasant，选 What。","What + (a/an) + 形容词 + 名词！ / How + 形容词或副词！","按 What 句型公式分步改写，复查 trips 的单复数、过去时态和句尾标点。"],
 ["V-4","句型转换","Neither…nor","说清两个人都不做的事","Both Jenny and her mother enjoy hiking in the countryside.（改为否定句）","Both Jenny and her mother don't enjoy…","Neither Jenny nor her mother enjoys hiking in the countryside.",["句型规则","主谓一致"],["Both","and"],"两者都不用 Neither…nor；动词与较近的 her mother 一致。","Both…don't 可能表示部分否定，Neither…nor 表示两者都不。","按 Neither…nor 公式分步改写，复查就近主语的单复数、动词时态和标点。"]
];
const pairs=[
 ["The ___ (long) of the bridge is 800 metres.","length"],["What's the ___ (high) of the tower?","height"],
 ["This book is very ___ (influence) in China.","influential"],["He is a ___ (success) businessman.","successful"],
 ["They are very clever students.（用 What 改为感叹句）","What clever students they are!"],["The weather is very hot today.（用 How 改为感叹句）","How hot the weather is today!"],
 ["Both Tom and Jerry like swimming.（用 Neither…nor 改为否定句）","Neither Tom nor Jerry likes swimming."],["Both my father and I are at home.（用 Neither…nor 改为否定句）","Neither my father nor I am at home."]
];
export function example(){
 const wrong=rows.map(([number,questionType,topic,plainTopic,stem,original,answer,causes,signals,reason,compare,studentTip])=>({
   number,questionType,topic,plainTopic,stem,original,answer,causes,signals,compare,studentTip,verdict:'错',correction:'无',
   answerKey:answer,answerKeySource:'老师红笔',steps:[reason,'放回原句核对意思和语法，答案为 '+answer+'。'],verification:reason,location:'原答选用 '+original+'，没有写出本句所需形式。'
 }));
 const good=Object.entries({II:[1,2,3,5,6],III:[1,4,5],IV:[1,2,5],V:[2,3,5]}).flatMap(([part,ns])=>ns.map(n=>({
   number:part+'-'+n,topic:'已掌握的语言运用',plainTopic:'读句子选对表达',stem:'样例仅提供此题题号及已判对状态。',original:'样例未附',correction:'无',answer:'样例未附',verification:'依据给定验收清单核对此题已判对。',verdict:'对'
 })));
 return {subject:'english',title:'同学，英语讲评来啦',grade:'七年级',unit:'河流与山脉',week:'12月第2周练习卷',praise:'这次列入已掌握的14道题，你都做对了。',questions:[...good,...wrong],pending:[],
 diagnosis:{advice:'先看空格前后判断要填哪类词，再选词或变形；改写后读一遍句子结构。',tags:['the ___ of → 名词','very ___ → 形容词','is ___ → 形容词']},
 exercises:[
   {forQuestion:'II-4',topic:wrong[0].topic,source:'自拟',prompt:'读短文，选出每空最合适的动词形式。',
     passage:"We went to the lake ___ the birds. When a duck landed on Dad’s hat, we couldn't help ___.",
     options:[['watch','watching','to watch'],['laughing','to laugh','laugh']],
     blanks:[{acceptedAnswers:['C']},{acceptedAnswers:['A']}]},
   {forQuestion:'III-2',topic:wrong[1].topic,source:'自拟',prompt:'读山谷游记，从词框中选词完成短文。',
     wordBox:['dangerous','flows','highest','quickly','length','danger'],
     wordClasses:['形容词','动词','形容词最高级','副词','名词','名词'],
     passage:'We climbed the ___ peak in the valley. Below us, a river ___ into a lake. After heavy rain, the water moves ___. The bridge is narrow and its total ___ is only 12 metres. It is ___ to cross it during a storm.',
     blanks:['highest','flows','quickly','length','dangerous'].map((a,i)=>({forQuestion:i===0||i===3?'III-2':'III-3',acceptedAnswers:[a]}))},
   ...pairs.map(([prompt,answer,...extra],i)=>({forQuestion:wrong[3+(i>>1)].number,topic:wrong[3+(i>>1)].topic,source:'自拟',prompt,answer,acceptedAnswers:[answer,...extra]}))
 ]};
}
