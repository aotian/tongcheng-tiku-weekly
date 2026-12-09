import { WeeklyError } from './http.js';
export const escapeMarkup = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function invalid(message){throw new WeeklyError(message,{code:'FIGURE_INVALID'});}
export function geometry(q){
  return q.geometry===true || Boolean(q.figure || q.figures?.length) || /几何|三角形|矩形|正方形|四边形|翻折|旋转|阴影|折叠|垂直平分|中心对称/.test([q.type,q.topic,q.topicProposal,q.stem,q.prompt].join(' '));
}
export function cropBox(value){
  if(!value || !['photo','x','y','w','h'].every(k=>Number.isSafeInteger(value[k]) && value[k]>=(['x','y'].includes(k)?0:1)))invalid('裁剪框须填照片序号（从1开始）和原图像素 x、y、w、h');
  return Object.fromEntries(['photo','x','y','w','h'].map(k=>[k,value[k]]));
}
export function drawFigure(f,stem=''){
  if(!f || typeof f!=='object' || Object.keys(f).some(k=>!['points','segments','polygons','labels','caption','constraints'].includes(k)))invalid('请提交结构化示意图');
  const pts=Object.entries(f.points || {});
  if(pts.length<2 || pts.length>100 || pts.some(([k,p])=>!/^.{1,12}$/u.test(k)||!Array.isArray(p)||p.length!==2||!p.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e7)))invalid('点坐标须为数学单位 [x,y]');
  const point=k=>{if(!Object.hasOwn(f.points,k))invalid('图中缺少点 '+k);return f.points[k];};
  const vec=edge=>{if(!Array.isArray(edge)||edge.length!==2)invalid('线段需要两个端点');const [a,b]=edge.map(point);return [b[0]-a[0],b[1]-a[1]];};
  const norm=v=>Math.hypot(...v);
  const length=(edge,n)=>{if(!(Number.isFinite(n)&&n>0)||Math.abs(norm(vec(edge))-n)>n*(0.01+1e-12))invalid('长度与条件不符：'+edge.join(''));};
  const perp=(a,b)=>{const u=vec(a),v=vec(b),d=norm(u)*norm(v);if(!d||Math.abs(u[0]*v[0]+u[1]*v[1])>d*(0.01+1e-12))invalid('垂直关系与坐标不符');};
  for(const {points,value} of f.constraints?.lengths || [])length(points,value);
  for(const [a,b] of f.constraints?.perpendiculars || [])perp(a,b);
  const s=stem.normalize('NFKC').replace(/\s+/g,'').replace(/垂直于|垂直/g,'⊥');
  for(const [,a,b,n] of s.matchAll(/([A-Z][′']?)([A-Z][′']?)[=＝](\d+(?:\.\d+)?)(?![\d./a-zA-Z])/g))length([a,b],Number(n));
  for(const [,a,b,c,d] of s.matchAll(/([A-Z][′']?)([A-Z][′']?)⊥([A-Z][′']?)([A-Z][′']?)/g))perp([a,b],[c,d]);
  const xs=pts.map(([,p])=>p[0]),ys=pts.map(([,p])=>p[1]);
  const xmin=Math.min(...xs),xmax=Math.max(...xs),ymin=Math.min(...ys),ymax=Math.max(...ys);
  const scale=Math.min(276/(xmax-xmin),166/(ymax-ymin));
  if(!Number.isFinite(scale))invalid('示意图至少需要两个不同位置');
  const xy=k=>{const [x,y]=point(k);return [160+(x-(xmin+xmax)/2)*scale,105-(y-(ymin+ymax)/2)*scale];};
  const shapes=[];
  for(const polygon of f.polygons || []){
    const names=Array.isArray(polygon)?polygon:polygon.points;
    if(!Array.isArray(names)||names.length<3)invalid('涂色多边形至少需要三个顶点');
    shapes.push('<polygon points="'+names.map(k=>xy(k).join(',')).join(' ')+'" fill="#FFF4E8" stroke="#B84E06"/>');
  }
  for(const edge of f.segments || []){
    const ends=Array.isArray(edge)?edge:edge.points;vec(ends);
    const [[x,y],[xx,yy]]=ends.map(xy);
    shapes.push('<line x1="'+x+'" y1="'+y+'" x2="'+xx+'" y2="'+yy+'" '+(edge.role==='target'?'stroke="#B84E06"':'stroke="#6E7687" stroke-dasharray="5 3"')+'/>');
  }
  for(const label of f.labels ?? pts.map(([k])=>({point:k,text:k}))){
    const [x,y]=xy(label.point);
    shapes.push('<text x="'+(x+4)+'" y="'+(y-4)+'" font-size="13">'+escapeMarkup(label.text ?? label.point)+'</text>');
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 210" width="640" height="420">'+shapes.join('')+'</svg>';
}
