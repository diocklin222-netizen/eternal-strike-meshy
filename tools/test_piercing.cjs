/* Testes do PIERCING SHOT (snipers atravessam até 3 inimigos alinhados).
   Uso:  npm start   (em outro terminal)   e depois:   node tools/test_piercing.cjs <ffa|ranked|br|brr> [shot]
   Precisa do Playwright instalado (npm i -g playwright; NODE_PATH=$(npm root -g)). Chama o combat.fire real do jogo
   com personagens alinhados, paredes sintéticas e uma parede REAL do mapa, e confere dano 100/75/50%, limite de 3 alvos,
   aliados, headshots, abates, aviso DOUBLE/TRIPLE PIERCING e ausência de dano duplicado. */
const { chromium } = require('playwright');
const MODE = process.argv[2]||'ffa';
const SHOT = process.argv[3]==='shot';
const OUT=require('os').tmpdir()+'/';
(async () => {
  const b = await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
  const p = await b.newPage({viewport:{width:1280,height:720}});
  const errs=[]; p.on('pageerror',e=>errs.push('PAGEERR '+e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,300))});
  await p.goto('http://localhost:'+(process.env.PORT||3000)+'/',{waitUntil:'load'});
  await p.waitForTimeout(3000);
  await p.click(`.lb-modes button[data-mode="${MODE}"]`);
  await p.click('#play');
  await p.waitForTimeout(7000);
  const res = await p.evaluate(()=>{
    const E=__ES, me=E.player.ch, V3=E.camera.position.constructor, out=[], log=(name,ok,info)=>out.push({name,ok:!!ok,info});
    const P=E.physics, C=E.combat;
    const enemies=E.characters.filter(c=>c!==me&&me.hostileTo(c));
    if(enemies.length<4) return {fatal:'poucos inimigos '+enemies.length};
    const dropOn=window.ES_DROP?ES_DROP.on:null; if(window.ES_DROP)ES_DROP.on=false;
    const savedCols=P.colliders; P.colliders=[];
    const O=new V3(0,1.6,0), D=new V3(1,0,0), perp=new V3(0,0,1);
    const A=E.player.weapons.all, cfgs={awp:A.awp.cfg,barrett:A.barrett.cfg,cheytac:A.cheytac.cfg,ak:A.ak47.cfg};
    const reset=(c,hp)=>{c.alive=true;c.maxHealth=Math.max(c.maxHealth||100,hp??100);c.health=hp??100;c.armor=0;c.helm=false;c._poseC=null;c.yaw=Math.PI/2;c.damagers.clear()};
    const place=(c,dist,off=0,part='body')=>{ c.body.pos.set(O.x+D.x*dist+perp.x*off,0,O.z+D.z*dist+perp.z*off); c._poseC=null;
      const hb=c.hitboxes().find(h=>h.part===part); const cy=(hb.min.y+hb.max.y)/2; c.body.pos.y+=O.y-cy; c.prevPos.copy(c.body.pos); c.renderPos.copy(c.body.pos); c._poseC=null; };
    const T=enemies.slice(0,5);
    let capture=false; const sink={damage:[],kill:[],pierce:[]};
    E.events.on('damage',e=>{if(capture)sink.damage.push({v:e.victim.name,a:e.amount,part:e.part,pierce:e.pierce,pierceN:e.pierceN})});
    E.events.on('kill',e=>{if(capture)sink.kill.push({v:e.victim.name,part:e.part,collateral:e.collateral,pierce:e.pierce,pierceKills:e.pierceKills})});
    E.events.on('pierce',e=>{if(capture)sink.pierce.push({n:e.n,kills:e.kills,hits:e.hits.map(h=>h.target.name)})});
    const shoot=(cfg,aim)=>{ sink.damage=[];sink.kill=[];sink.pierce=[]; capture=true; const k0=me.kills; const r=C.fire(me,O,aim||D,cfg,{}); capture=false; return {r,sink:JSON.parse(JSON.stringify(sink)),dk:me.kills-k0}};
    const far=(c)=>{c.body.pos.set(-300,0,-300);c.prevPos.copy(c.body.pos);c.renderPos.copy(c.body.pos);c._poseC=null};
    const park=()=>T.forEach(far);
    const near=(a,b)=>Math.abs(a-b)<=Math.max(1.5,Math.abs(b)*.012);/* o dano base cai ~0,5%/10 m com a distância (já existia) */
    const MUL=window.ES_PIERCE.mul;
    const base=(cfg,part)=>{park();reset(T[0],5000);place(T[0],20,0,part||'body');const s=shoot(cfg);return s.sink.damage[0].a};
    const rawAt=(cfg,dists,part)=>{const m=window.ES_PIERCE.mul.slice();window.ES_PIERCE.mul=[1,1,1];park();T.slice(0,dists.length).forEach((c,i)=>{reset(c,5000);place(c,dists[i],0,part||'body')});const sh=shoot(cfg);window.ES_PIERCE.mul=m;return sh.sink.damage.map(x=>x.a)};
    const okMul=(d,raw)=>d.length===raw.length&&d.every((v,i)=>i===0?v>0:near(v,raw[i]*MUL[i]));
    const bB=base(cfgs.awp), bH=base(cfgs.awp,'head');
    log('base AWP corpo/cabeça medidos (com multiplicadores do jogador)',bB>0&&bH>bB,{corpo:bB,cabeca:bH});

    /* A) 1 alvo */
    park();reset(T[0],5000);place(T[0],20);
    let s=shoot(cfgs.awp);
    log('A 1 alvo: 100% do dano, 1 hit, sem aviso de piercing',T[0].health===5000-bB&&s.r.hits.length===1&&s.sink.pierce.length===0,{hp:T[0].health,hits:s.r.hits.length,pierceEv:s.sink.pierce.length});
    /* B) 2 alinhados */
    park();T.slice(0,2).forEach(c=>reset(c,5000));place(T[0],20);place(T[1],30);
    s=shoot(cfgs.awp);let d=s.sink.damage.map(x=>x.a);
    log('B 2 alinhados: 100% + 75%, evento DOUBLE (n=2)',d[0]===bB&&near(d[1],bB*MUL[1])&&s.sink.pierce.length===1&&s.sink.pierce[0].n===2,{dmg:d,esperado:[bB,Math.round(bB*.75)],pierce:s.sink.pierce});
    /* C) 3 alinhados com pouca vida */
    park();T.slice(0,3).forEach(c=>reset(c,40));place(T[0],20);place(T[1],30);place(T[2],42);
    s=shoot(cfgs.awp);d=s.sink.damage.map(x=>x.a);
    log('C 3 alinhados com 40 HP: dano 100/75/50% e os 3 eliminados (+3 abates)',okMul(d,rawAt(cfgs.awp,[20,30,42]))&&s.dk===3&&s.sink.pierce[0]?.n===3&&s.sink.pierce[0].kills===3,{dmg:d,dk:s.dk,pierce:s.sink.pierce});
    log('C2 abates: 2º=DOUBLE PIERCING, 3º=TRIPLE PIERCING; só o 2º e o 3º são collateral',s.sink.kill.length===3&&s.sink.kill[1].pierceKills===2&&s.sink.kill[2].pierceKills===3&&s.sink.kill[1].collateral&&s.sink.kill[2].collateral&&!s.sink.kill[0].collateral,s.sink.kill);
    log('C3 nomes exibidos',window.ES_PIERCE.names[2]==='DOUBLE PIERCING'&&window.ES_PIERCE.names[3]==='TRIPLE PIERCING',window.ES_PIERCE.names);
    /* C4) 3 alinhados com vida cheia (100): dano 100/75/50% mata só o 1º (o jogo precisa de pouca vida nos outros) */
    park();T.slice(0,3).forEach(c=>reset(c,100));place(T[0],20);place(T[1],30);place(T[2],42);
    s=shoot(cfgs.awp);
    log('C4 3 alinhados com 100 HP: não elimina todos (exige pouca vida)',s.dk<3&&T[2].alive,{dk:s.dk,hp:T.slice(0,3).map(c=>Math.round(c.health))});
    /* D) 4 alinhados: o 4º intacto */
    park();T.slice(0,4).forEach(c=>reset(c,5000));place(T[0],18);place(T[1],26);place(T[2],34);place(T[3],44);
    s=shoot(cfgs.awp);
    log('D 4 alinhados: só 3 atingidos, o 4º intacto (sem perfuração infinita)',s.r.hits.length===3&&T[3].health===5000&&s.sink.pierce[0].n===3,{hits:s.r.hits.length,hp:T.slice(0,4).map(c=>c.health)});
    /* E) parcialmente alinhados */
    park();T.slice(0,3).forEach(c=>reset(c,5000));place(T[0],20);place(T[1],30,0.9);place(T[2],40);
    s=shoot(cfgs.awp);d=s.sink.damage.map(x=>x.a);
    log('E 2º fora da linha (0,9 m): ignorado; 3º alinhado vira a 2ª posição (75%)',s.r.hits.length===2&&T[1].health===5000&&near(d[1],bB*.75),{dmg:d,hits:s.r.hits.map(h=>h.target.name)});
    park();T.slice(0,2).forEach(c=>reset(c,5000));place(T[0],20);place(T[1],30,0.7);
    s=shoot(cfgs.awp);
    log('E2 2º alvo 0,7 m ao lado: errado, só 1 atingido',s.r.hits.length===1&&T[1].health===5000,{hits:s.r.hits.length});
    park();T.slice(0,2).forEach(c=>reset(c,5000));place(T[0],20);place(T[1],30,0.30);
    s=shoot(cfgs.awp);
    log('E3 2º alvo raspando (0,30 m): atinge só se o hitbox cruzar a linha (braço); consistente com hitbox',s.r.hits.length===2?s.r.hits[1].part==='arms':true,{hits:s.r.hits.map(h=>h.part)});
    /* F) paredes */
    const wall=(dist,h=6)=>{const c=[O.x+D.x*dist,O.z+D.z*dist];const n=P.colliders.length;P.addBox({x:c[0]-.3,y:0,z:c[1]-3},{x:c[0]+.3,y:h,z:c[1]+3},'wallG');return n};
    park();T.slice(0,3).forEach(c=>reset(c,5000));place(T[0],20);place(T[1],30);place(T[2],42);
    let n0=wall(25);s=shoot(cfgs.awp);
    log('F1 parede entre 1º e 2º: só o 1º atingido, sem aviso de piercing',s.r.hits.length===1&&T[1].health===5000&&T[2].health===5000&&s.sink.pierce.length===0,{hits:s.r.hits.length});
    P.colliders.length=n0;T.slice(0,3).forEach(c=>reset(c,5000));
    n0=wall(36);s=shoot(cfgs.awp);
    log('F2 parede entre 2º e 3º: 1º e 2º atingidos, 3º protegido',s.r.hits.length===2&&T[2].health===5000,{hits:s.r.hits.length});
    P.colliders.length=n0;T.slice(0,3).forEach(c=>reset(c,5000));
    n0=wall(10);s=shoot(cfgs.awp);
    log('F3 parede na frente de todos: ninguém atingido',s.r.hits.length===0&&T.slice(0,3).every(c=>c.health===5000),{hits:s.r.hits.length});
    P.colliders.length=n0;
    /* G) sem dano duplicado */
    park();T.slice(0,3).forEach(c=>reset(c,5000));place(T[0],20);place(T[1],30);place(T[2],40);
    s=shoot(cfgs.awp);
    const names=s.r.hits.map(h=>h.target.name),dm=s.sink.damage.map(x=>x.v);
    const sumOf=(c)=>s.sink.damage.filter(x=>x.v===c.name).reduce((a,x)=>a+x.a,0);
    log('G cada jogador sofre 1 hit e 1 evento de dano; HP bate com a soma',new Set(names).size===3&&new Set(dm).size===3&&T.slice(0,3).every(c=>5000-c.health===sumOf(c)),{names,dm,loss:T.slice(0,3).map(c=>5000-c.health)});
    /* H) headshots */
    park();T.slice(0,3).forEach(c=>reset(c,100));place(T[0],20,0,'head');place(T[1],30,0,'head');place(T[2],42,0,'head');
    s=shoot(cfgs.awp);d=s.sink.damage.map(x=>x.a);
    log('H1 3 headshots: 100/75/50% do dano de cabeça, 3 eliminados, abates contados',okMul(d,rawAt(cfgs.awp,[20,30,42],'head'))&&s.sink.damage.every(x=>x.part==='head')&&s.dk===3&&s.sink.kill.length===3,{dmg:d,dk:s.dk});
    park();T.slice(0,3).forEach(c=>reset(c,300));place(T[0],20,0,'head');place(T[1],30,0,'head');place(T[2],42,0,'head');
    s=shoot(cfgs.awp);d=s.sink.damage.map(x=>x.a);
    log('H2 headshot no 1º = morte garantida (300 HP); no 3º NÃO é instakill (sobra vida)',!T[0].alive&&T[2].alive&&near(300-T[2].health,d[2])&&d[2]<300,{hp:T.slice(0,3).map(c=>Math.round(c.health)),dmg:d});
    park();T.slice(0,2).forEach(c=>{reset(c,5000);c.helm=true});place(T[0],20,0,'head');place(T[1],30,0,'head');
    s=shoot(cfgs.awp);d=s.sink.damage.map(x=>x.a);
    log('H3 capacete respeitado na perfuração: 2º = 75% do 1º, e dano de cabeça menor que o tiro 1º com instakill',near(d[1],d[0]*.75)&&d[0]<5000,{dmg:d});
    /* I) outras snipers e armas */
    for(const k of ['cheytac','barrett']){
      park();T.slice(0,3).forEach(c=>reset(c,5000));place(T[0],20);place(T[1],30);place(T[2],42);
      s=shoot(cfgs[k]);d=s.sink.damage.map(x=>x.a);
      log('I '+k+': 100/75/50%',okMul(d,rawAt(cfgs[k],[20,30,42]))&&d.length===3,{dmg:d,parts:s.sink.damage.map(x=>x.part)});
    }
    park();T.slice(0,3).forEach(c=>reset(c,5000));place(T[0],20);place(T[1],30);place(T[2],42);
    s=shoot(cfgs.ak);
    log('I3 AK-47 (não-sniper): 1 alvo, sem evento piercing, 2º/3º intactos',s.r.hits.length===1&&s.sink.pierce.length===0&&T[1].health===5000&&T[2].health===5000,{hits:s.r.hits.length});
    /* J) aliados */
    const ally=E.characters.find(c=>c!==me&&!me.hostileTo(c)&&c.alive);
    if(ally){park();reset(ally,5000);reset(T[0],5000);reset(T[1],5000);place(ally,15);place(T[0],25);place(T[1],35);
      s=shoot(cfgs.awp);
      log('J aliado no meio da linha: não leva dano e não gasta vaga de perfuração (2 inimigos atingidos)',ally.health===5000&&s.r.hits.length===2&&s.sink.pierce[0]?.n===2,{allyHp:ally.health,hits:s.r.hits.length});
    } else log('J aliados: modo sem aliados (todos contra todos) — n/a',true,{});
    /* K) kills do jogador / estatísticas + aviso visual */
    park();T.slice(0,3).forEach(c=>reset(c,40));place(T[0],20);place(T[1],30);place(T[2],42);
    const k0=me.kills,m0=E.progression.match.kills; s=shoot(cfgs.awp);
    const banner=document.getElementById('pierce');
    log('K contagem de abates: personagem +3',me.kills-k0===3,{kills:me.kills-k0,matchKills:E.progression.match.kills-m0});
    log('K2 aviso na tela: TRIPLE PIERCING visível',banner&&banner.classList.contains('t3')&&/TRIPLE PIERCING/.test(banner.textContent),{txt:banner&&banner.textContent});
    window.__lastBanner=banner&&banner.textContent;
    /* L) parede REAL do mapa: o tiro não atravessa construção de verdade */
    P.colliders=savedCols;
    let real=null;
    for(const c of savedCols){ if(c.tag==='floor'||c.max.y<2.5||c.min.y>.5)continue; const sx=c.max.x-c.min.x,sz=c.max.z-c.min.z;
      for(const ax of ['x','z']){ const th=ax==='x'?sx:sz,len=ax==='x'?sz:sx; if(th<.15||th>.7||len<4)continue;
        const cx=(c.min.x+c.max.x)/2,cz=(c.min.z+c.max.z)/2;
        for(const sg of [-1,1]){ const dd=ax==='x'?new V3(-sg,0,0):new V3(0,0,-sg); const o=new V3(cx+(ax==='x'?sg*6:0),1.6,cz+(ax==='z'?sg*6:0));
          const h=P.raycast(o,dd,12); if(h&&h.dist>5.3&&h.dist<6.4&&h.dist+0.5<12){ const behind=P.raycast(new V3(cx-(ax==='x'?sg*1.5:0),1.6,cz-(ax==='z'?sg*1.5:0)),dd,1); real={o,dd,ax,sg,cx,cz}; break } }
        if(real)break } if(real)break }
    if(real){
      const Ow=real.o, Dw=real.dd;
      const put=(c,d)=>{c.alive=true;c.health=c.maxHealth=5000;c.armor=0;c.helm=false;c.yaw=0;c._poseC=null;c.body.pos.set(Ow.x+Dw.x*d,0,Ow.z+Dw.z*d);c._poseC=null;const hb=c.hitboxes().find(h=>h.part==='body');c.body.pos.y+=1.6-(hb.min.y+hb.max.y)/2;c.prevPos.copy(c.body.pos);c.renderPos.copy(c.body.pos);c._poseC=null};
      park();put(T[0],3);put(T[1],9);put(T[2],14);
      sink.damage=[];capture=true;const r=C.fire(me,Ow,Dw,cfgs.awp,{});capture=false;
      log('L parede REAL do mapa (1º na frente, 2º e 3º atrás da parede): só o 1º é atingido',r.hits.length===1&&T[1].health===5000&&T[2].health===5000,{hits:r.hits.length,parede:{ax:real.ax,cx:Math.round(real.cx),cz:Math.round(real.cz)}});
    } else log('L parede real: não achei geometria adequada neste mapa (n/a)',true,{});
    if(window.ES_DROP&&dropOn!==null)ES_DROP.on=dropOn;
    return {out,mode:E.mode};
  });
  console.log('MODO',MODE,JSON.stringify({mode:res.mode,fatal:res.fatal}));
  let fails=0;for(const r of (res.out||[])){ if(!r.ok)fails++; console.log((r.ok?'PASS ':'FAIL ')+r.name+(r.ok?'':'   -> '+JSON.stringify(r.info)));}
  console.log('RESUMO',MODE,(res.out||[]).length-fails+'/'+(res.out||[]).length,'passaram; erros de página:',errs.length?errs.join(' | '):'nenhum');
  if(SHOT){ await p.screenshot({path:OUT+'pierce_banner_'+MODE+'.png'}); }
  await b.close();
})();
