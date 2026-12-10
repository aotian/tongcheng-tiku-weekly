// Synthetic exercise data. Correct-item numbers are supplied; their original stems were not.
const rows=[
 ["II-4","完形选择","固定搭配","读懂固定说法","The lake was so beautiful that many people can't help ___4___ photos.","A. take","C. taking",["固定搭配"],["can't help"],"can't help doing sth. 是“忍不住做某事”。","can't help doing（忍不住做）与 went there to do（去那里为了做）用途不同。","看到 can't help，想一想后面该接什么形式。"],
 ["III-2","选词填空","形容词最高级","比较一组事物时选对词形","The ___2___ river in the world is the Nile.","F. bad","B. longest",["上下文信号"],["The","in the world"],"the 和 in the world 共同提示在整个范围内比较。","the + 最高级 + in / of… 是常见结构。","先找比较的范围，再选表示程度的词。"],
 ["III-3","选词填空","词性判断","看空格前后选对词","This can be good for farmland. But it is ___3___ if a river floods your house.","D. falls","F. bad",["词性判断"],["But","is"],"is 后接形容词；But 提示转折，房屋被淹是坏事。","falls 是动作，bad 描述情况。","先看空格前的 is，再联系前后句。"],
 ["IV-3","词形转换","形容词变名词","看空格位置判断该填哪类词","The (long) of the Yellow River is about 5,464 kilometres.","longest","length",["词性判断"],["The","of"],"the 与 of 中间需要名词，long 对应的名词是 length。","long → length；high → height；deep → depth。","读完 the 和 of，再决定要填的词。"],
 ["IV-4","词形转换","名词变形容词","从词尾判断怎样形容事物","Her words were very (influence) and changed my decision.","influent","influential",["构词法"],["very"],"very 修饰形容词，表示有影响力的词为 influential。","influence 是名词或动词，influential 是形容词。","写完词尾后，回到整句再读一遍。"],
 ["V-1","句型转换","感叹句","感叹时选择合适的开头","They had truly pleasant trips to West Lake.（改为感叹句）","How pleasant trips they had to West Lake","What pleasant trips they had to West Lake!",["句型规则"],["pleasant trips"],"感叹的中心是复数名词 trips，前有形容词 pleasant，选 What。","What + (a/an) + 形容词 + 名词！ / How + 形容词或副词！","先圈出要感叹的名词，再选句子开头。"],
 ["V-4","句型转换","Neither…nor","说清两个人都不做的事","Both Jenny and her mother enjoy hiking in the countryside.（改为否定句）","Both Jenny and her mother don't enjoy…","Neither Jenny nor her mother enjoys hiking in the countryside.",["句型规则","主谓一致"],["Both","and"],"两者都不用 Neither…nor；动词与较近的 her mother 一致。","Both…don't 可能表示部分否定，Neither…nor 表示两者都不。","检查靠近动词的人，再读一遍动词词尾。"]
];
const pairs=[
 ["The film was so funny that we couldn't help ___ (laugh).","laughing"],["She couldn't help ___ (cry) when she heard the news.","crying"],
 ["The Pacific is ___ (big) ocean in the world.","the biggest"],["Of all the boys in our class, Tom runs ___ (fast).","fastest","the fastest"],
 ["Eating too much sugar is ___ for your teeth. (bad / badly / falls)","bad"],["The river is very ___ (pollute) now. Many fish have died.","polluted"],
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
 exercises:pairs.map(([prompt,answer,...extra],i)=>({forQuestion:wrong[i>>1].number,topic:wrong[i>>1].topic,source:'自拟',prompt,answer,acceptedAnswers:[answer,...extra]}))};
}
