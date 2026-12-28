// Resolve only the current teacher's completed imports. IDs are hints, never access grants.
export function localPapers(store, userId, classId) {
  if (!store?.list || !store.load || !userId || !classId) return [];
  const result = [];
  for (const entry of store.list(userId)) {
    if (entry.classId !== classId || entry.executionStatus !== 'done') continue;
    const d = store.load(userId, entry.id);
    if (!d?.commitOnly || d.classId !== classId || d.execution?.status !== 'done') continue;
    const questions = (d.questions || []).flatMap(q => {
      const id = q.reuseQuestionId || d.execution.questionIdMap?.[q.id];
      return typeof id === 'string' && id ? [{id, stem:q.content, number:q.originalNo}] : [];
    });
    if (questions.length) result.push({draftId:entry.id, title:d.title, questions});
  }
  return result;
}
