/* MA1: presentation vocabulary shared by map packs and saved forest encounters.
   Every pose uses a resolved event. It never schedules a combat hit or changes a save. */
const MonsterMotion=(()=>{
  const active=new WeakMap();
  let epoch=0;
  const priority={bleed:1,guard:2,'guard-bleed':2,hurt:3,'guard-damage':4,'critical-hurt':5,death:6};
  const duration={bleed:180,hurt:220,guard:230,'guard-bleed':230,'guard-damage':230,'critical-hurt':240,death:220};
  const family=kind=>['moth','wyrm'].includes(kind)?'flying':['tree','elder','golem'].includes(kind)?'heavy':kind==='goblin'?'agile':'beast';
  const mode=move=>['attack','heavy','charge','fang','crush'].includes(move)?'melee':['dust','bind','breath'].includes(move)?'ranged':'legacy';
  // Alpha >=128 bounds of the existing art, mirrored as it is in the scene.
  // Sheets use frame 5 at the fixed contact; their resting frames stay untouched.
  const inkBounds={boar:[.1806,.4375,.9514,.9375],golem:[.1458,.1389,.9861,.9514],
    wolf:[.0195,.3008,.9805,.9805],moth:[.0195,.1641,.9805,.9805],tree:[.0195,.0859,.9805,.9805],
    goblin:[.0195,.125,.9805,.9805],tusk:[.0033,.005,.99,1],alpha:[.0033,.0042,1,.9958],
    wyrm:[.0035,.0071,1,.9964],elder:[.0035,0,.9965,.9964]};
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const pixels=(x,y,scale=1,rotate=0)=>({x,y,scale,rotate});
  const pixelPose=p=>'translate('+p.x.toFixed(3)+'px,'+p.y.toFixed(3)+'px) rotate('+p.rotate.toFixed(3)+'deg) scale('+p.scale.toFixed(4)+')';
  function closePlan(kind,{box,W,H,frontier=H*.94,boss=false,legacy=false,peers=1,lane=0,miss=false,move='attack',contact=.45,pivot=.94}={}){
    if(!box || !W || !H || mode(move)==='legacy')return null;
    const bounds=inkBounds[kind]||inkBounds.tree,center=[box.left+box.width*(bounds[0]+bounds[2])/2,box.top+box.height*(bounds[1]+bounds[3])/2];
    const origin=[box.left+box.width*.5,box.top+box.height*pivot],ranged=mode(move)==='ranged';
    let scale=1.04,targetY=center[1],targetX=center[0];
    if(!ranged){
      const width=box.width*(bounds[2]-bounds[0]);
      if(!boss && !legacy){
        scale=Math.max(1.66,Math.min(1.85,W*(peers>1?.62:.78)/width));
        targetY=Math.max(H*.95,center[1]+H*.11);
      }else{
        scale=Math.max(1.22,Math.min(1.65,W*.9/width));
        const gap=frontier-center[1];
        // Leave room for the existing canvas frame 4/5 phase and a readout's
        // contact-time layout. A near-edge body must not stop short when either
        // shifts the alpha center across the 12px threshold.
        targetY=boss?(gap>12?center[1]+Math.max(28,gap*(legacy?.96:.87)):Math.max(frontier,center[1])):
          gap>0?Math.max(frontier,center[1]+28):center[1];
      }
      targetX=W*(peers>1?(peers===2?(lane?.72:.28):.22+lane*.56/Math.max(1,peers-1)):legacy?.58:.52);
      if(miss)targetX+=W*(center[0]<W*.5?-.13:.13);
      // Keep the head and attack silhouette inside the visible forest; feet can
      // pass the near edge, which is clipped before the player's fixed readout.
      const half=width*scale/2;
      targetX=clamp(targetX,Math.min(W*.47,half+4),Math.max(W*.53,W-half-4));
    }
    const hit=pixels(targetX-(origin[0]+(center[0]-origin[0])*scale),targetY-(origin[1]+(center[1]-origin[1])*scale),scale);
    const f=family(kind),draw=pixels(box.width*(f==='agile'?-.09:-.035),f==='flying'?-7:3,.95,f==='heavy'?-5:f==='flying'?-8:-7);
    if(ranged){draw.x=0;draw.y=0;draw.scale=.98;draw.rotate=f==='flying'?-7:-4;}
    const held=Math.min(.73,contact+(boss?.16:.12));
    const arrive=ranged?contact:contact*.78;
    const states=[{offset:0,...pixels(0,0)},
      {offset:contact*.3,...draw},{offset:contact*.45,...draw},
      {offset:arrive,...hit},{offset:contact,...hit},{offset:held,...hit},
      {offset:.83,...pixels(hit.x*.28,hit.y*.28,1+(scale-1)*.22,miss?(targetX<W*.5?-4:4):0)},
      {offset:1,...pixels(0,0)}];
    return {box,center,origin,frontier,mode:ranged?'ranged':'melee',states,
      frames:states.map(p=>({offset:p.offset,transform:pixelPose(p)}))};
  }
  function sample(plan,age){
    if(!plan)return pixels(0,0);
    const t=clamp(age/300,0,1),list=plan.states;
    let i=1;while(i<list.length-1 && list[i].offset<t)i++;
    const a=list[i-1],b=list[i],k=clamp((t-a.offset)/(b.offset-a.offset),0,1),out={};
    for(const key of ['x','y','scale','rotate'])out[key]=a[key]+(b[key]-a[key])*k;
    return out;
  }
  function pointAt(plan,point,age){
    if(!plan)return point;
    const p=sample(plan,age),angle=p.rotate*Math.PI/180,dx=(point[0]-plan.origin[0])*p.scale,dy=(point[1]-plan.origin[1])*p.scale;
    return [plan.origin[0]+p.x+dx*Math.cos(angle)-dy*Math.sin(angle),plan.origin[1]+p.y+dx*Math.sin(angle)+dy*Math.cos(angle)];
  }
  function boxAt(plan,age){
    const b=plan.box,points=[[b.left,b.top],[b.left+b.width,b.top],[b.left,b.top+b.height],[b.left+b.width,b.top+b.height]].map(p=>pointAt(plan,p,age));
    const left=Math.min(...points.map(p=>p[0])),top=Math.min(...points.map(p=>p[1]));
    return {left,top,width:Math.max(...points.map(p=>p[0]))-left,height:Math.max(...points.map(p=>p[1]))-top};
  }
  const transformAt=(plan,age)=>pixelPose(sample(plan,age));
  const pose=(x,y,r,sx=1,sy=sx)=>'translate('+x+'%,'+y+'%) rotate('+r+'deg) scale('+sx+','+sy+')';
  function attackFrames(kind,{contact=.45,boss=false,tight=false,miss=false,close}={}){
    if(close)return close.frames;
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
    if(old?.key===key){
      if(old.frames!==frames){old.animation.effect.setKeyframes(frames);old.frames=frames;}
      return old.animation;
    }
    if(old?.until>performance.now() && name!=='attack' && Number(old.at)===Number(at) && (priority[old.pose]||0)>(priority[name]||0))return old.animation;
    old?.animation.cancel();
    const animation=node.animate(frames,{duration:ms,fill:'both',easing:'linear'});
    animation.currentTime=Math.max(0,age);
    const entry={key,at,frames,pose:name,animation,until:performance.now()+ms-age};active.set(node,entry);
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
    node.dataset.monsterRange=options.close?.mode || mode(options.move);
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
  return {family,mode,closePlan,sample,pointAt,boxAt,transformAt,priority,duration,attackFrames,reactionFrames,attack,reaction,verdict,reset,stop,get epoch(){return epoch;}};
})();
