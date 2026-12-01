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
  // The actual eye/muzzle in the approved, mirrored pictures. A perspective
  // approach grows about this feature, rather than moving every face down a lane.
  const faces={boar:[.75,.685],golem:[.58,.27],wolf:[.90,.72],moth:[.77,.58],tree:[.60,.35],
    goblin:[.72,.46],tusk:[.687,.58],alpha:[.92,.48],wyrm:[.91,.36],elder:[.80,.32]};
  const faceRegions={boar:[.60,.52,.96,.78],golem:[.43,.13,.75,.42],wolf:[.68,.58,.995,.84],
    moth:[.63,.43,.90,.70],tree:[.46,.23,.75,.46],goblin:[.57,.32,.88,.60],
    tusk:[.45,.34,.94,.82],alpha:[.73,.29,.995,.63],wyrm:[.76,.26,.995,.51],elder:[.65,.20,.92,.47]};
  const faceAnchor=kind=>faces[kind]||faces.tree;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const pixels=(x,y,scale=1,rotate=0)=>({x,y,scale,rotate});
  function pixelPose(p,axis) {
    if(axis!==undefined){
      const angle=Math.atan(axis)*180/Math.PI;
      // The two constant skews make the eye-to-foot line an unchanged axis at every keyframe.
      return 'skewX('+angle.toFixed(6)+'deg) scaleX('+p.scale.toFixed(6)+') skewX('+(-angle).toFixed(6)+'deg)';
    }
    return 'translate('+p.x.toFixed(3)+'px,'+p.y.toFixed(3)+'px) rotate('+p.rotate.toFixed(3)+'deg) scale('+p.scale.toFixed(4)+')';
  }
  function visibleFaceScale(kind,box,origin,axis,W,peak) {
    const [left,top,right,bottom]=faceRegions[kind]||faceRegions.tree;
    const [fx,fy]=faceAnchor(kind);
    const eyeCore=(edge,eye)=>eye+(edge-eye)*.60;
    // The map clip allows 12px of bleed. Keep the eyes inside it and leave room for the jaw or wings.
    const edge=8;
    let limit=peak;
    for(const u of [left,right])for(const v of [top,bottom]){
      const x=box.left+eyeCore(u,fx)*box.width,y=box.top+eyeCore(v,fy)*box.height;
      const delta=x-origin[0]-axis*(y-origin[1]);
      if(delta>0)limit=Math.min(limit,1+Math.max(0,W+edge-x)/delta);
      if(delta<0)limit=Math.min(limit,1+Math.max(0,x+edge)/-delta);
    }
    return limit;
  }
  function closePlan(kind,{box,W,H,boss=false,legacy=false,peers=1,lane=0,miss=false,move='attack',contact=.45,pivot=.94,planted=false}={}){
    if(!box || !W || !H || (!planted && mode(move)==='legacy'))return null;
    const bounds=inkBounds[kind]||inkBounds.tree,center=[box.left+box.width*(bounds[0]+bounds[2])/2,box.top+box.height*(bounds[1]+bounds[3])/2];
    const origin=[box.left+box.width*.5,box.top+box.height*pivot], range=mode(move), ranged=range==='ranged';
    const f=family(kind),[fx,fy]=faceAnchor(kind),face=[box.left+box.width*fx,box.top+box.height*fy];
    let hit,draw,recover,axis;
    if(planted && range==='melee' && face[1]!==origin[1]){
      axis=(face[0]-origin[0])/(face[1]-origin[1]);
      const solo=boss?1.45:kind==='boar'?1.72:f==='flying'?1.58:1.64;
      const emphasis=peers>1?Math.min(1.45,solo):solo;
      const peak=visibleFaceScale(kind,box,origin,axis,W,miss?1+(emphasis-1)*.9:emphasis);
      draw=pixels(0,0,.93);
      hit=pixels(0,0,peak);
      recover=pixels(0,0,1+(peak-1)*.23);
    }else if(planted){
      // Ranged skills and unclassified poses keep their smaller rooted tilt.
      const facing=origin[0]<W*.5 ? 1 : -1;
      const tilt=facing*(ranged?4:f==='heavy'?5:f==='flying'?6:8)*(boss?.8:1);
      draw=pixels(0,0,.96,-tilt*.65);
      hit=pixels(0,0,ranged?1.035:1.06,tilt);
      recover=pixels(0,0,1.02,tilt*.25);
    }else if(ranged){
      const scale=1.04;
      hit=pixels((center[0]-origin[0])*(1-scale),(center[1]-origin[1])*(1-scale),scale);
      draw=pixels(0,0,.98,f==='flying'?-7:-4);
      recover=pixels(hit.x*.28,hit.y*.28,1+(scale-1)*.22);
    }else{
      const region=faceRegions[kind]||faceRegions.tree,minimum=boss||legacy?1.15:1.6;
      let scale=boss?1.79:kind==='boar'?2.18:2.0;
      // Shoulders, feet and wing tips may leave the frame. Preserve the face,
      // including its lower muzzle, before reducing the accepted enlargement.
      const horizontal=(W-16)/(box.width*(region[2]-region[0]));
      const lower=(H-4-face[1]+H*.022)/(box.height*Math.max(.001,region[3]-fy));
      const upper=(face[1]-4+H*.022)/(box.height*Math.max(.001,fy-region[1]));
      scale=Math.max(minimum,Math.min(scale,horizontal,lower,upper));
      const left=8+box.width*(fx-region[0])*scale,right=W-8-box.width*(region[2]-fx)*scale;
      const centerShift=clamp((W*.5-face[0])*.4,-W*.12,W*.12);
      let targetX=clamp(face[0]+(peers>1?-W*.035:centerShift),left,right);
      if(miss){
        const side=face[0]<W*.5?-1:1,pass=face[0]+side*W*.085;
        targetX=clamp(pass<left||pass>right?face[0]-side*W*.085:pass,left,right);
      }
      if(peers>1)targetX=clamp(targetX,Math.max(left,W*(.12+lane*.16)),Math.min(right,W*(.88-(peers-1-lane)*.16)));
      const lowerEdge=face[1]+box.height*(region[3]-fy)*scale;
      const targetY=face[1]-Math.min(H*.022,Math.max(0,lowerEdge-(H-4)));
      const anchored=(s,angle,dx,dy)=>{
        const a=angle*Math.PI/180,x=(face[0]-origin[0])*s,y=(face[1]-origin[1])*s;
        return pixels(face[0]+dx-origin[0]-x*Math.cos(a)+y*Math.sin(a),face[1]+dy-origin[1]-x*Math.sin(a)-y*Math.cos(a),s,angle);
      };
      hit=anchored(scale,0,targetX-face[0],targetY-face[1]);
      draw=anchored(.95,f==='heavy'?-4:f==='flying'?-5:-6,-W*.007,0);
      recover=anchored(1+(scale-1)*.22,miss?(targetX<W*.5?-3:3):0,(targetX-face[0])*.28,(targetY-face[1])*.28);
    }
    const held=Math.min(.73,contact+(boss?.16:.12));
    const arrive=ranged?contact:contact*.78;
    const states=[{offset:0,...pixels(0,0)},
      {offset:contact*.3,...draw},{offset:contact*.45,...draw},
      {offset:arrive,...hit},{offset:contact,...hit},{offset:held,...hit},
      {offset:.83,...recover},
      {offset:1,...pixels(0,0)}];
    return {box,center,face,origin,mode:ranged?'ranged':'melee',axis,states,
      frames:states.map(p=>({offset:p.offset,transform:pixelPose(p,axis)}))};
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
    const p=sample(plan,age),[ox,oy]=plan.origin,dx=point[0]-ox,dy=point[1]-oy;
    if(plan.axis!==undefined)return [ox+dx*p.scale+(1-p.scale)*plan.axis*dy,point[1]];
    const angle=p.rotate*Math.PI/180,x=dx*p.scale,y=dy*p.scale;
    return [ox+p.x+x*Math.cos(angle)-y*Math.sin(angle),oy+p.y+x*Math.sin(angle)+y*Math.cos(angle)];
  }
  function boxAt(plan,age){
    const b=plan.box,points=[[b.left,b.top],[b.left+b.width,b.top],[b.left,b.top+b.height],[b.left+b.width,b.top+b.height]].map(p=>pointAt(plan,p,age));
    const left=Math.min(...points.map(p=>p[0])),top=Math.min(...points.map(p=>p[1]));
    return {left,top,width:Math.max(...points.map(p=>p[0]))-left,height:Math.max(...points.map(p=>p[1]))-top};
  }
  const transformAt=(plan,age)=>pixelPose(sample(plan,age),plan?.axis);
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
      if(name==='attack' && options.close){
        if(old.frames!==frames){old.animation.effect.setKeyframes(frames);old.frames=frames;}
        old.animation.currentTime=Math.max(0,age);
      }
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
  return {family,mode,faceAnchor,closePlan,sample,pointAt,boxAt,transformAt,priority,duration,attackFrames,reactionFrames,attack,reaction,verdict,reset,stop,get epoch(){return epoch;}};
})();
