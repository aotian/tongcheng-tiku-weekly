import { WeeklyError } from './http.js';

// Native questions keep their bank ID, grading and per-question Learn editor.
// A text prompt with A/B options cannot produce clickable choices in Learn.
export function homeworkItem(item, index) {
  const kind = item.itemType ?? item.item_type;
  const id = item.questionId ?? item.question_id ?? item.question?.id;
  const type = String(item.questionType ?? item.question?.type ?? item.type ?? '').toLowerCase();
  const prompt = item.prompt_md ?? item.prompt;
  const options = item.options ?? item.question?.options;
  const choice = /^(?:choice|single|multiple|single_choice|multiple_choice|mcq|judge|boolean|tf|六选五|选择题?|单选题?|多选题?|判断题?)$/.test(type)
    || (options && Object.keys(options).length >= 2)
    || /(?:^|[\s?？:：])A[.．、)][\s\S]+?B[.．、)]/.test(prompt || '');
  const blank = /^(?:blank|fill|fill_blank|fill_in_blank|填空题?)$/.test(type);
  const subjective = /^(?:open|open-ended|open_ended|subjective|essay|writing|short_answer|主观题?|问答题?|简答题?|作文)$/.test(type);
  const fail = message => { throw new WeeklyError('第 ' + (index + 1) + ' 项' + message, {code:'ANSWER_MODE'}); };
  const row = {
    ...(item.id != null ? {id:item.id} : {}), ...(item.title != null ? {title:item.title} : {}),
    score:Number(item.score ?? 0), order_index:item.orderIndex ?? item.order_index ?? index,
    is_required:(item.isRequired ?? item.is_required) !== false,
  };
  const audio = item.audioUrl ?? item.audio_url;
  if (audio) row.audio_url = audio;
  if (id) return {...row,item_type:'question',question_id:id};
  if (choice) fail('是选择题，请先匹配或录入带选项的正式题目并提供 questionId，不能用拍照框代替点选。');
  if (kind === 'question' || (!prompt && kind !== 'prompt')) fail('缺少题库 questionId。');
  if (!String(prompt ?? '').trim()) fail('缺少题干。');
  const kinds = item.responseKinds ?? item.response_kinds ?? [];
  const code = kinds.includes('code') || kinds.includes('file');
  const fill = blank || (!type && !code && /_{2,}|＿{2,}|填空题/.test(prompt));
  const response = fill ? ['text'] : (code || (!subjective && kinds.length && item.id)) ? kinds : ['text','image'];
  return {...row,item_type:'prompt',prompt_md:prompt,response_kinds:response,
    ...(response.includes('code') && {code_languages:item.code_languages ?? item.codeLanguages}),
    ...(response.some(k => ['file','image'].includes(k)) && {max_files:item.max_files || item.maxFiles || 3})};
}

export function classroomMode(question) {
  const type = String(question.questionType ?? question.type ?? '').toLowerCase();
  if (/^(multiple_choice|multiple|多选题?)$/.test(type)) return 'multiple_choice';
  if (/^(choice|single_choice|single|mcq|单选题?|选择题?)$/.test(type)) return 'single_choice';
  if (/^(judge|tf|boolean|判断题?)$/.test(type)) return 'judge';
  if (/^(blank|fill|fill_blank|fill_in_blank|open|open-ended|open_ended|essay|short_answer|subjective|writing|填空题?|主观题?|问答题?|简答题?|作文)$/.test(type)) return 'short_text';
  if (type === 'code' || type === 'oj') return type;
  return question.responseMode ?? 'single_choice';
}
