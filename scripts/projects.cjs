"use strict";
function isProject(e){return ["festival","public-art","residency","project"].includes(e.type)}
function renderProjects(l,p,records,works){
 const E=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const intro={en:"Site-responsive artistic practices through art festivals, public art projects, artist residencies and other artistic projects. Unlike Works (individual artworks) and Exhibitions (solo and group exhibitions), Projects traces artistic practice in relation to specific places, landscapes and environments.",ja:"芸術祭、パブリックアート、アーティスト・イン・レジデンスなど、特定の場所や風景、環境との関係から展開される芸術実践の記録。Works（個々の作品）、Exhibitions（個展・グループ展）とは異なり、土地や環境に根ざした制作活動を紹介します。",zh:"記錄透過藝術節、公共藝術計畫、藝術家駐村等，在與特定場所、風景及環境的關係中展開的藝術實踐。不同於 Works（個別作品）與 Exhibitions（個展及聯展），Projects 著重於與地方及環境相關的創作活動。"}[l];
 const names={en:["Art festival","Public art","Artist-in-residence","Art project","Other projects"],ja:["芸術祭","パブリックアート","アーティスト・イン・レジデンス","アートプロジェクト","その他のプロジェクト"],zh:["藝術節","公共藝術","藝術家駐村","藝術計畫","其他計畫"]}[l];
 const T=(o,k)=>o[k+"_"+l]||o[k+"_en"]||"",r="../".repeat(p?2:1),local=r+p,types=["festival","public-art","residency","project"],priority=["enoshima-art-festival-2025-26","tsurumi-public-art-project-2024-26","hirono-air-2025-26"];
 const title=e=>e.id===priority[2]&&l==="ja"?"広野アーティスト・イン・レジデンス":T(e,"title").replace(/^『|』$/g,"");
 const date=e=>String(e.year)+(e.year_end?"–"+e.year_end:""),place=e=>l==="zh"?e.venue_display_zh||T(e,"city"):[T(e,"venue"),T(e,"city")].filter(Boolean).join(l==="en"?", ":"、");
 const link=e=>local+"exhibitions/"+e.slug+"/",related=e=>works.filter(w=>[...(e.artwork_ids||[]),...(e.related_artwork_ids||[])].includes(w.id)||(w.exhibition_ids||[]).includes(e.id)).sort((a,b)=>(b.year||0)-(a.year||0));
 const groups=new Map();for(const e of records.filter(e=>isProject(e)&&(l==="zh"||!e.languages?.length||e.languages.includes(l)))){const k=e.project_group||e.id;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(e)}
 const rank=e=>priority.includes(e.id)?priority.indexOf(e.id):99;
 const ordered=[...groups.values()].map(es=>es.sort((a,b)=>(b.year_end||b.year)-(a.year_end||a.year))).sort((a,b)=>rank(a[0])-rank(b[0])||(b[0].year_end||b[0].year)-(a[0].year_end||a[0].year));
 const row=e=>`<li><span class="project-date">${E(date(e))}</span> ${e.has_page?`<a href="${link(e)}">${E(title(e))}</a>`:E(title(e))}<span class="project-meta">${E(names[types.indexOf(e.type)])} · ${E(place(e))}</span></li>`;
 const cards=[],other=[];
 for(const es of ordered){const e=es[0],im=es.map(x=>related(x).find(w=>w.images?.length)?.images[0]||x.images?.[0]).find(Boolean),first=es.find(x=>x.has_page);
 if(!im&&!first){other.push(...es);continue}
 const pic=im?`<img class="project-cover" src="${r+E(im.thumb||im.path)}" alt="${E(T(im,"alt"))}" loading="lazy" decoding="async">`:"";
 const years=es.length===1&&priority.slice(0,2).includes(e.id)?[...new Set(related(e).map(w=>w.year).filter(Boolean))]:[];
 cards.push(`<article class="project-card"><h2>${first?`<a href="${link(first)}">${E(title(e))}</a>`:E(title(e))}</h2><p class="project-meta">${E(names[types.indexOf(e.type)])} · ${E(es.length===1?date(e):Math.min(...es.map(x=>x.year))+"–"+Math.max(...es.map(x=>x.year_end||x.year)))} · ${E(place(e))}</p>${pic?(first?`<a href="${link(first)}" aria-label="${E(title(e))}">${pic}</a>`:pic):""}${years.length?`<p class="project-years">${years.map(y=>`<a href="${local}works/${related(e).find(w=>w.year===y).slug}/">${y}</a>`).join(" ")}</p>`:es.length>1?`<ul class="project-records">${es.map(row).join("")}</ul>`:first?`<p class="project-years"><a href="${link(first)}">${E(date(first))} →</a></p>`:""}</article>`)}
 return `<header class="page-head"><h1>Projects</h1><p class="prose project-intro">${E(intro)}</p></header><div class="project-grid">${cards.join("")}</div>${other.length?`<section class="project-other"><h2 class="section-label">${E(names[4])}</h2><ul class="project-records">${other.map(row).join("")}</ul></section>`:""}`;
}
module.exports={isProject,renderProjects};
