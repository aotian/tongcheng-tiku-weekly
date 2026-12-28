import {readFileSync} from 'node:fs';

let script;
export function withFormulas(html) {
  script ??= readFileSync(new URL('../assets/courseware-v2/katex/katex.min.js',import.meta.url),'utf8')
    .replace(/<\/script/gi,'<\\/script');
  return html.replace('</head>',()=>'<script>'+script+'</script><script>'+panelFormula.toString()+'</script></head>');
}

// KaTeX outputs native MathML. No fonts, HTML injection or network requests.
export function panelFormula(el, value) {
  const src=String(value ?? '').replace(/(\d+)\s*\^\{?\\circ\}?/g,'$1°');
  const pattern=/\$\$([\s\S]+?)\$\$|\$([^$\n]+)\$|\\\((.+?)\\\)|\\\[(.+?)\\\]|\\(?:[dt]?frac|sqrt)(?:\{(?:[^{}]|\{[^{}]*\})*\}){1,2}|[a-zA-Z0-9]+\^(?:\{[^{}]+\}|[\d+-]+)|√(?:\d+|[a-zA-Z])/g;
  el.replaceChildren();
  let start=0;
  for(const match of src.matchAll(pattern)){
    el.append(src.slice(start,match.index));
    const span=document.createElement('span');
    try {
      const tex=(match[1]||match[2]||match[3]||match[4]||match[0]).replace(/√(\d+|[a-zA-Z])/g,'\\sqrt{$1}');
      window.katex.render(tex,span,{output:'mathml',trust:false,throwOnError:true,maxExpand:200,maxSize:10});
      span.querySelector('annotation')?.remove();
      el.append(span);
    } catch { el.append(match[0]); }
    start=match.index+match[0].length;
  }
  el.append(src.slice(start));
}
