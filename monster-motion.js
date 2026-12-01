/* MA1: presentation vocabulary shared by map packs and saved forest encounters.
   Every pose uses a resolved event. It never schedules a combat hit or changes a save. */
const MonsterMotion=(()=>{
  const active=new WeakMap();
  let epoch=0;
  const priority={bleed:1,guard:2,'guard-bleed':2,hurt:3,'guard-damage':4,'critical-hurt':5,death:6};
  const duration={bleed:180,hurt:220,guard:230,'guard-bleed':230,'guard-damage':230,'critical-hurt':240,death:220};
  const family=kind=>['moth','wyrm'].includes(kind)?'flying':['tree','elder','golem'].includes(kind)?'heavy':kind==='goblin'?'agile':'beast';
  const pose=(x,y,r,sx=1,sy=sx)=>'translate('+x+'%,'+y+'%) rotate('+r+'deg) scale('+sx+','+sy+')';
  function attackFrames(kind,{contact=.45,boss=false,tight=false,miss=false}={}){
    const f=family(kind),weight=boss?.78:1,reach=(tight?.72:1)*(miss?.72:1)*weight;
    let draw,hit,pass;
    if(f==='heavy'){
      draw=pose(-1,2,-3,1.035,.955);hit=pose(2,6*reach,5*weight,1.13,1.07);pass=pose(1,5*reach,3,1.09,1.04);
    }else if(f==='flying'){
      draw=pose(-3,-8,-7,.93,1.045);hit=pose(3,13*reach,6*weight,1.17,1.1);pass=pose(4,8*reach,3,1.12,1.06);
    }else if(f==='agile'){
      draw=pose(-9,-2,-8,.95,1.02);hit=pose(8,10*reach,10*weight,1.17,1.1);pass=pose(11,7*reach,5,1.11,1.05);
    }else{
      draw=pose(-3,2,-5,1.025,.92);hit=pose(2,11*reach,3*weight,1.24,1.15);pass=pose(3,8*reach,1,1.17,1.1);
    }
    return [{transform:'none',offset:0,easing:'ease-in'},
      {transform:draw,offset:contact*.48,easing:'cubic-bezier(.18,.7,.25,1)'},
      {transform:hit,offset:contact},
      {transform:pass,offset:Math.min(.75,contact+(boss?.17:.11)),easing:'cubic-bezier(.22,.7,.32,1)'},
      {transform:'none',offset:1}];
  }
  function reactionFrames(name,{kind='boar',boss=false,direction=1}={}){
    const weight=(family(kind)==='heavy'?.65:1)*(boss?.75:1),d=direction*weight;
    if(name==='bleed')return [{filter:'brightness(1)'},{filter:'brightness(1.32) saturate(1.15)',offset:.2},{filter:'brightness(1)'}];
    if(name==='guard'||name==='guard-bleed')return [{transform:'none',filter:'brightness(1)'},
      {transform:pose(0,2,0,1.055,.91),filter:'brightness('+(name==='guard-bleed'?1.3:1)+')',offset:.18},
      {transform:pose(0,2,0,1.055,.91),filter:'brightness(1)',offset:.58},{transform:'none',filter:'brightness(1)'}];
    const slip=direction*(boss?.9:1)*(family(kind)==='heavy'?.9:1);
    if(name==='guard-damage')return [{transform:'none'},
      {transform:pose(0,2,0,1.04,.93),filter:'brightness(1.18)',offset:.14},
      {transform:pose(-9*slip,-1,-7*slip,.97,1),filter:'brightness(1.3)',offset:.4},
      {transform:pose(-8*slip,-1,-6*slip,.98,1),filter:'brightness(1.12)',offset:.62},
      {transform:'none',filter:'brightness(1)'}];
    if(name==='death')return [{opacity:1,transform:'none',filter:'brightness(1.4)'},
      {opacity:.86,transform:pose(-3*d,4,-10*d,1,.86),offset:.22},
      {opacity:0,transform:pose(-7*d,15,-27*d,.93,.6),filter:'brightness(.7)'}];
    const critical=name==='critical-hurt',power=critical?1.65:1;
    return [{transform:'none',filter:'brightness(1)'},
      {transform:pose(-5*d*power,-3*weight*power,-5*d*power,.96,1.025),filter:'brightness('+(critical?1.85:1.5)+')',offset:.14},
      {transform:pose(-5*d*power,-3*weight*power,-5*d*power,.96,1.025),filter:'brightness(1.2)',offset:.31},
      {transform:pose(1.4*d,0,1.5*d,1,1),filter:'brightness(1)',offset:.62},
      {transform:'none',filter:'brightness(1)'}];
  }
  function play(node,frames,options){
    if(!node || !motionEnabled())return null;
    const {key,at,age=0,pose:name='attack',duration:ms=300}=options;
    if(age>=ms)return null;
    const old=active.get(node);
    if(old?.key===key)return old.animation;
    if(old?.until>performance.now() && name!=='attack' && Number(old.at)===Number(at) && (priority[old.pose]||0)>(priority[name]||0))return old.animation;
    old?.animation.cancel();
    const animation=node.animate(frames,{duration:ms,fill:'both',easing:'linear'});
    animation.currentTime=Math.max(0,age);
    const entry={key,at,pose:name,animation,until:performance.now()+ms-age};active.set(node,entry);
    node.dataset.monsterKey=key;node.dataset.monsterAt=at;
    node.dataset[name==='attack'?'monsterAction':'monsterPose']=name;
    const finish=()=>{
      if(active.get(node)!==entry)return;
      active.delete(node);delete node.dataset.monsterKey;delete node.dataset.monsterAt;
      delete node.dataset.monsterPose;delete node.dataset.monsterAction;
      if(name==='attack'){delete node.dataset.monsterPhase;node.classList.remove('hm-lunge');}
      animation.cancel();
    };
    animation.finished.then(finish,finish);
    return animation;
  }
  function attack(node,kind,options){
    if(!node)return null;
    node.dataset.monsterFamily=family(kind);
    return play(node,attackFrames(kind,options),{...options,pose:'attack',duration:300});
  }
  function reaction(node,name,options){return name?play(node,reactionFrames(name,options),{...options,pose:name,duration:duration[name]}):null;}
  function verdict({result,damage=0,physical,critical=false,bleedOnly=false,defeated=false}){
    if(defeated)return 'death';
    if(result==='blocked')return damage?(bleedOnly?'guard-bleed':'guard-damage'):'guard';
    if(bleedOnly || (damage>0 && (result==='miss'||result==='guard'||physical===0)))return 'bleed';
    if(result==='miss'||!damage)return '';
    return critical||result==='critical'?'critical-hurt':'hurt';
  }
  function reset(root){
    root?.querySelectorAll('[data-monster-role]').forEach(node=>{
      active.get(node)?.animation.cancel();active.delete(node);
      delete node.dataset.monsterPose;delete node.dataset.monsterAction;delete node.dataset.monsterAt;delete node.dataset.monsterKey;
      delete node.dataset.monsterPhase;node.classList.remove('hm-lunge');
    });
    root?.querySelectorAll('[data-monster-ghost]').forEach(node=>node.remove());
  }
  function stop(root){epoch++;reset(root);}
  return {family,priority,duration,attackFrames,reactionFrames,attack,reaction,verdict,reset,stop,get epoch(){return epoch;}};
})();
