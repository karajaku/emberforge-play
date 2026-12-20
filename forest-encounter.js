'use strict';

// 전투 시계와 실제 진형을 읽어 그린다. 진행도와 공격 시각은 전투 규칙이 소유한다.
window.ForestEncounter=(()=>{
  const clamp=t=>Math.min(1,Math.max(0,t));
  const smooth=t=>clamp(t)**2*(3-2*clamp(t));
  const focus={x:0,y:0,id:null,contact:null};
  const camera={distance:0,group:null};
  const bossCombatFrames={
    tusk:{narrow:51,regular:25,large:25,forefoot:0,guideGap:8},
    alpha:{narrow:26,regular:32,large:33,forefoot:24,guideGap:6},
    wyrm:{narrow:23,regular:0,large:0,forefoot:0,guideGap:6,
      shiftX:{narrow:32,regular:12,large:10},entryX:{narrow:62,regular:61,large:57}},
    elder:{narrow:22,regular:0,large:0,forefoot:4,guideGap:6,stageShiftX:{narrow:-20,regular:-12,large:-12}},
  };
  let live=null,pan=null,raf=0,observer=null;
  const feet={boar:8/176,golem:7/144,wolf:1/64,goblin:5/256,tree:5/256,moth:5/256,'mud-person':8/128,'hollow-stag':8/128};
  // 적은 길 위의 한 자리에 서 있고 카메라만 다가간다. 전열은 이 걸음 수만큼 떨어져 선다.
  const spacing=4;
  // 새 무리는 이만큼 먼 길 끝에서 작게 나타난다. 먼 만큼 화면에서 걷는 시간도 길다(전투 규칙의 시각은 그대로).
  const entry={steps:14,near:10,ms:1300,full:900,seen:.12};
  // 적마다 처음 정한 길 위의 자리. 도착할 때까지 바꾸지 않는다.
  let posts=new Map();
  function creature(e,elapsed,html,mark) {
    const hp=e.hp>0 && e.hp<e.maxHp?
      '<span class="hm-mob-hp" role="meter" aria-label="'+html(e.name)+' 체력" aria-valuemin="0" aria-valuemax="'+e.maxHp+'" aria-valuenow="'+e.hp+'"><i style="width:'+100*e.hp/e.maxHp+'%"></i></span>':'';
    return '<div class="hm-body mw-wolf" style="--body-ratio:1;--head:2%">'+
      '<div class="hm-action-pose"><div class="hm-react-pose"><div class="hm-pixels mw-pixels" aria-hidden="true"></div></div></div>'+
      mark+hp+'</div>';
  }

  function display(unit,pixels,name,frame,inset='0') {
    const idle=name==='idle';
    if(unit.dataset.wolfPose!==name || +unit.dataset.wolfFrame!==frame) {
      unit.dataset.wolfPose=name;
      unit.dataset.wolfFrame=frame;
      pixels.style.backgroundImage=idle?'var(--mw-walk)':'var(--mw-actions)';
      pixels.style.backgroundSize=idle?'600% 100%':'300% 300%';
      pixels.style.backgroundPosition=idle?(20*frame)+'% 0':(50*(frame%3))+'% '+(50*Math.floor(frame/3))+'%';
    }
    pixels.style.inset=inset;
  }
  const step=(age,first,second)=>age<first?0:age<first+second?1:2;
  function action(unit,pixels,cue,now) {
    const h=cue.hit, age=now-cue.contact;
    unit.dataset.wolfAt=h.at;
    if(h.defeated) {
      display(unit,pixels,'death',6+step(age,50,70));
      pixels.style.opacity=String(Math.min(1,(220-age)/55));
    } else if(h.side==='enemy') {
      const phase=step(age+135,135,75);
      const miss=h.result==='miss';
      const forward=phase===0?0:phase===1?1:(165-age)/90;
      const lane=+unit.dataset.cell%3-1;
      const offset=(miss?(lane<0?-2:9):-lane*2)*forward;
      const growth=(miss?9:lane?21:31)*forward;
      unit.style.zIndex='18';
      unit.dataset.wolfResult=h.result;
      // 크기를 바꾼 뒤 원본 픽셀을 다시 그려 확대 중에도 윤곽을 보존한다.
      display(unit,pixels,['prepare','contact','recover'][phase],phase,
        [forward*10-growth,-growth/2-offset,-forward*10,-growth/2+offset].map(v=>v+'%').join(' '));
    } else {
      const critical=h.result==='critical'||h.critical;
      display(unit,pixels,critical?'critical-hurt':'hurt',3+step(critical?age*220/240:age,60,90));
    }
  }

  function geometry(arena,forest,protectGuide,protectGauge){
    const scene=arena.getBoundingClientRect(),wide=forest.width>forest.height,small=forest.height<680;
    const stop=wide ? .567 : small ? .698 : .704;
    const top=forest.top-scene.top;
    const growth=arena.nextElementSibling?.classList.contains('hm-growth');
    const ground=top+stop*forest.height;
    const narrow=window.innerWidth<=340;
    const map=(protectGuide||protectGauge)&&narrow?arena.closest('.hunt-map'):null;
    const guide=protectGuide?map?.querySelector('.journey-guide')?.getBoundingClientRect():null;
    const gauge=protectGauge?map?.querySelector('.journey-gate')?.getBoundingClientRect():null;
    const guideTop=guide?.height ? guide.top-scene.top : Infinity;
    const gaugeBottom=gauge?.height?gauge.bottom:null;
    return {w:scene.width,h:scene.height,forestHeight:forest.height,forestWidth:forest.width,
      top,left:forest.left-scene.left,ground:growth?Math.min(ground,scene.height-12):ground,growth,guideTop,gaugeBottom,
      flank:wide ? .97 : small ? .925 : .9};
  }
  // 등급이 오르면 그림과 자리가 함께 커진다. 앞줄 중앙의 유니크(59.5%)도 보스(66%)보다 작다.
  const gradeSize={magic:1.15,rare:1.3,unique:1.4};
  // 일반 몬스터는 한 마리만 남아도 같은 자리에서 같은 배율을 쓴다.
  function frameWidth(box,lane,boss=false,aspect=1){
    const size=boss ? .66 : lane ? .365 : .425;
    return Math.min(box.w*size,box.h*(boss ? .76 : .48)*aspect);
  }
  // 도착 시점에 앞쪽 줄기 사이의 빈 곳을 찾아 적이 설 가로 위치를 정한다.
  function clearing(box,path,lane,z,ratio,side,pair) {
    const wing=frameWidth(box,1);
    const front=path.depth((box.ground-box.top)/ratio);
    const flank=front/box.flank;
    let left=.32*wing,right=box.forestWidth-left;
    for(const row of path.rows){
      if(row.kind!=='tree'||row.z>flank+5)continue;
      const guard=Math.min(1,(flank+5-row.z)/4);
      if(row.side<0)left=Math.max(left,((row.x+row.w)*ratio+wing*.31)*guard);
      else right=Math.min(right,box.forestWidth-(box.forestWidth-row.x*ratio+wing*.31)*guard);
    }
    const gap=Math.min(.56*wing,Math.max(.46*wing,(right-left)/2));
    const mid=Math.max(left+gap,Math.min(right-gap,path.center(front)*ratio));
    // 줄기 옆에서는 실제 몸통 폭만큼을 먼저 확보한다.
    function avoid(x,z,size){
      const scale=path.scale(z)*ratio,origin=path.center(z)*ratio;
      for(const row of path.rows){
        const release=box.forestWidth>box.forestHeight?Math.max(4.5,Math.min(10,row.z-flank-1)):4.5;
        const distance=Math.abs(row.z-z),range=z<row.z?release:7;
        if(row.kind!=='tree'||distance>range)continue;
        const u=Math.min(1,(range-distance)/(range-1));
        const clearance=Math.abs(row.offset)-.26*row.w/path.scale(row.z);
        const overlap=row.side*(x-origin)+size*22/64-clearance*scale;
        if(overlap>0)x-=row.side*overlap*u*u*(3-2*u);
      }
      return x;
    }
    // 양쪽 중 한 마리가 줄기를 피하면 선두도 두 마리 사이로 비켜 얼굴을 드러낸다.
    const lead=(avoid(mid-gap,flank,wing)+avoid(mid+gap,flank,wing))/2;
    const stop=lane?mid+lane*gap:pair?Math.min(right,lead+.38*gap):lead;
    return avoid(stop,z,side);
  }

  // 도착했을 때의 구도를 먼저 정한다. 길가의 나무도 그 시점의 자리로 옮겨 놓고 빈 곳을 찾는다.
  function settle(box,path,v,stopAt){
    const lane=v.cell%3-1,ratio=box.forestWidth/path.width;
    const key=[stopAt.toFixed(3),v.cell,v.kind,box.w,box.h,box.ground,box.forestWidth,box.forestHeight].join();
    const old=posts.get(v.id);
    if(old?.key===key)return old;
    const end=ForestPath.frame(stopAt,path.width,path.height,0),ahead=stopAt-path.distance;
    const rows=path.rows.filter(r=>r.kind==='tree'&&r.z-ahead>1).map(r=>{
      const z=r.z-ahead,scale=end.scale(z),w=r.w/path.scale(r.z)*scale;
      return {...r,z,w,x:end.center(z)+r.offset*scale-w/2};
    });
    // 정면 원화의 99칸을 중앙 도착 시 116px로 맞추고 양옆은 기존 깊이 비율을 따른다.
    const width=Math.round((gradeSize[v.unit.dataset.grade]||1)*(v.kind==='hollow-stag'?Math.min(116*128/99,box.w*.52,box.h*.55)*(lane ? .365/.425 : 1):
      frameWidth(box,lane,v.boss,v.aspect)));
    const height=end.horizon*ratio;
    const z=end.depth((height+(box.ground-box.top-height)*(lane?box.flank:1))/ratio);
    const center=end.center(z)*ratio,pair=old?.pair??v.pair;
    const x=clearing(box,{...end,rows},lane,z,ratio,width,pair);
    return {key,pair,z,width,offset:(x-center)/(end.scale(z)*ratio)};
  }

  function project(box,path,v,post,ahead,approachProgress,motion){
    const lane=v.cell%3-1,ratio=box.forestWidth/path.width;
    const z=post.z+ahead,scale=path.scale(z)*ratio;
    // 승인 비교 화면의 몸체 폭을 기준으로 그림만 같은 비율로 키운다.
    const finalWolf=v.kind==='wolf'&&window.ForestActorPacks?.usesFinalWolf?.();
    const finalFern=v.kind==='hollow-stag'&&window.ForestActorPacks?.usesFinalFern?.();
    // 사슴은 앞줄 중앙의 150px 기준 칸만 256px로 늘린다. 옆줄은 같은 원근을 따른다.
    const pictureScale=v.kind==='boar'?9/8:finalWolf?5/4:finalFern?256/150:1;
    const slotWidth=post.width*post.z/z;
    const w=Math.round(slotWidth*pictureScale),h=w/v.aspect;
    // 늑대가 서 있던 자리는 이전 그림의 실제 발끝을 기준으로 잇는다.
    const oldWolfFootLift=finalWolf?Math.round(slotWidth)/64:0;
    const groundY=path.y(z)*ratio-oldWolfFootLift;
    const combatFrame=v.boss&&v.display&&bossCombatFrames[v.kind];
    let combatDrop=0,combatShiftX=0,entryShiftX=0;
    if(combatFrame&&box.forestHeight>box.forestWidth){
      // 접근을 그대로 이어서 알림과 안내 카드 사이에 발을 디딘다.
      const viewport=window.innerWidth;
      const narrow=viewport<=340,size=narrow?'narrow':viewport<402?'regular':'large';
      const wanted=combatFrame[size]*approachProgress;
      const horizontal=combatFrame.shiftX||(camera.elderAutoNotice?combatFrame.stageShiftX:null);
      combatShiftX=(horizontal?.[size]??0)*approachProgress;
      // 안개 속의 첫 출현부터 알림 옆 길을 쓴다. 첫 타격 시선은 교전 자리로 이어진다.
      entryShiftX=motion?(combatFrame.entryX?.[size]??0):0;
      const forefoot=narrow?combatFrame.forefoot*w*(v.display.narrowScale??1)/(v.display.referenceWidth??v.display.width):0;
      const guideClearance=box.guideTop-box.top-groundY-focus.y-combatFrame.guideGap-forefoot;
      combatDrop=Math.min(wanted,guideClearance);
    }
    const baseY=groundY+combatDrop,center=path.center(z)*ratio,baseX=center+post.offset*scale+combatShiftX+entryShiftX;
    const sole=finalWolf?8/176:finalFern?8/256:feet[v.kind]||0;
    v.point={baseX,baseY,z,center,offset:post.offset,weightX:0,sole,combatDrop,combatShiftX};
    v.pose=[100*(box.left+baseX)/box.w,100*(1-(box.top+baseY+h*sole)/box.h),100*w/box.w,100*h/box.h];
    v.unit.forestPoint=v.point;
    const style=v.unit.style;
    for(const [i,key] of ['--x','--y','--w','--h'].entries())style.setProperty(key,v.pose[i]+'%');
    style.zIndex=String(13-Math.max(0,v.row)*3-(lane?1:0));
  }

  // Keep the widest authored pose on-screen even while the view follows another actor.
  // Only the art and its label move; the projected slot and attack coordinates stay fixed.
  function fitSideArt(v,box,narrow){
    const {unit,display,pose,cell}=v;
    if(!display?.inkRight||!pose||!Number.isInteger(cell)||cell%3===1)return;
    const {width,cell:artCell,inkLeft,inkRight,referenceWidth=width,narrowScale=1}=display;
    const cx=pose[0]*box.w/100+focus.x;
    const artWidth=pose[2]*box.w/100*artCell/referenceWidth*(narrow?narrowScale:1);
    const left=cx+(inkLeft/artCell-.5)*artWidth,right=cx+(inkRight/artCell-.5)*artWidth;
    const room=6;
    const shift=v.row>0?0:Math.max(0,room-left)+Math.min(0,box.w-room-right);
    const offset=Math.round(shift*4)/4+'px';
    if(unit.style.getPropertyValue('--pack-edge-x')!==offset)unit.style.setProperty('--pack-edge-x',offset);
    return offset!=='0px';
  }

  // 원본 행동과 피격·사망 모션을 유지한 채 앞의 줄기와 길섶만 실루엣대로 뺀다.
  // 보스는 그림에만 마스크를 걸어 머리 위 체력 막대는 항상 읽을 수 있게 한다.
  function mask(v,path,box){
    const {unit,art,point:p,pose}=v;
    const style=(art || unit).style;
    const scale=box.forestWidth/path.width;
    const w=pose[2]*box.w/100,h=pose[3]*box.h/100;
    const x=p.baseX+p.weightX-w/2,y=p.baseY-h*(1-p.sole);
    const images=[],positions=[],sizes=[],pad=v.lunging ? .6 : .09;
    for(const row of path.rows){
      if(row.z>=p.z||row.opacity<.1||row.kind==='bough')continue;
      if(row.x*scale>x+(1+pad)*w||(row.x+row.w)*scale<x-w*pad||
          row.y*scale>y+(1+pad)*h||(row.y+row.h)*scale<y-h*(pad+.2))continue;
      images.push('url("'+row.image.src+'")');
      positions.push((row.x*scale-x)+'px '+(row.y*scale-y)+'px');
      sizes.push(row.w*scale+'px '+row.h*scale+'px');
    }
    if(images.length){
      // 가림의 바탕은 불투명한 기존 땅 그림의 알파를 써서 첫 합성 때의 그라데이션 연산을 피한다.
      style.maskImage='url("'+PathScene.assetUrl('ground')+'"),'+images.join(',');
      style.maskComposite='subtract'+',add'.repeat(images.length);
      style.maskPosition='center,'+positions.join(',');
      style.maskSize='300% 300%,'+sizes.join(',');
    }else if(style.maskImage){
      style.maskImage=style.maskPosition=style.maskSize=style.maskComposite='';
    }
  }

  function clearBossHealthNotice(view,box){
    const boss=view.find(v=>v.boss);
    const bar=boss?.bar;
    if(!bar)return;
    const elderFloor=boss.kind==='elder'&&box.gaugeBottom!==null;
    if(elderFloor){
      const body=bar.parentElement,pack=boss.unit.parentElement;
      const recoiling=pack.hasAttribute('data-recoil');
      const transform=recoiling?getComputedStyle(pack).transform:'none';
      const displacementY=transform==='none'?0:new DOMMatrixReadOnly(transform).f;
      // 현재 흔들림을 빼고 측정한다. 새 타격 경계의 보정은 표시와 같은 틱에 CSS가 적용한다.
      const floor=box.gaugeBottom+4-body.getBoundingClientRect().top+displacementY+'px';
      if(bar.style.getPropertyValue('--elder-hp-floor')!==floor)bar.style.setProperty('--elder-hp-floor',floor);
    }
    const slot=document.getElementById('noticeSlot');
    const oldLift=parseFloat(bar.style.getPropertyValue('--boss-hp-lift'))||0;
    let lift=0;
    const notice=slot&&getComputedStyle(slot).visibility!=='hidden'?
      document.getElementById('toast').getBoundingClientRect():null;
    if(notice||box.gaugeBottom!==null){
      const b=bar.getBoundingClientRect();
      const top=b.top+oldLift,bottom=b.bottom+oldLift;
      if(notice&&b.left<notice.right&&b.right>notice.left){
        const noticeGap=top-notice.bottom;
        // 아래쪽 경계만 스치면 체력 막대가 알림 위로 순간 이동하지 않게 한다.
        if(bossCombatFrames[boss.kind]&&boss.display&&noticeGap>=-2&&noticeGap<2)lift=noticeGap-2;
        else if(top<notice.bottom&&bottom>notice.top)lift=bottom-notice.top+4;
      }
      if(box.gaugeBottom!==null&&!elderFloor)lift=Math.min(lift,top-box.gaugeBottom-2);
    }
    if(lift!==oldLift)bar.style.setProperty('--boss-hp-lift',lift+'px');
  }
  // 기존 칼질·피격 transform은 유지하고 손잡이의 보행 이동만 별도로 넘긴다.
  function sway(){
    const layer=document.querySelector('.hunt-map .hm-foreground');
    if(!layer)return;
    const eye=window.PathScene?.frame?.eye;
    const power=document.body.dataset.motion==='on'&&eye?1:0;
    layer.style.setProperty('--mw-hand-x',power?eye.handX+'px':'0px');
    layer.style.setProperty('--mw-hand-y',power?eye.handY+'px':'0px');
    layer.style.setProperty('--mw-hand-turn',power?eye.turn+'deg':'0deg');
  }


  function hold(){
    cancelAnimationFrame(raf);
    live=null;
  }

  function members(arena,row){
    const list=[...arena.querySelectorAll('.hm-pack .hm-mob[data-unit][data-cell]')].map(unit=>{
      const data=unit.dataset;
      return {unit,kind:data.kind,cell:+data.cell,id:data.unit,row:Math.floor(+data.cell/3)-row,
        boss:data.boss==='true',elapsed:+data.elapsed,ready:+data.readyAt,
        display:window.ForestActorPacks?.displayFor?.(data.kind),
        aspect:+unit.querySelector('.hm-body').style.getPropertyValue('--body-ratio')||1,
        art:unit.querySelector('.hm-boss-art,.hm-boar-art,.hm-wolf-art,.hm-fern-art,.hm-final-art'),bar:data.boss==='true'?unit.querySelector('.hm-mob-hp'):null,
        pixels:unit.querySelector('.mw-pixels')};
    });
    return list;
  }

  // 새 무리가 나타날 거리. 굽은 길에서는 무리가 화면 안에 보이는 데까지 당기고,
  // 밀린 타격 때문에 걸을 시간이 짧으면 그만큼 가까이에서 시작해 지나치게 빨리 달리지 않는다.
  function reach(box,ms){
    const w=box.forestWidth,ratio=w/PathScene.frame.width;
    const f=ForestPath.frame(camera.distance,PathScene.frame.width,PathScene.frame.height,0);
    const stop=f.depth((box.ground-box.top)/ratio);
    let steps=entry.steps;
    while(steps>entry.near&&Math.abs(f.center(stop+steps)*ratio/w-.5)>.27)steps--;
    return Math.max(spacing,steps*Math.min(1,ms/entry.full));
  }

  // 처치 장면은 규칙보다 늦게 보이므로 준비 시각에 맞추면 걸을 시간이 거의 남지 않는다.
  // 규칙의 전진 시간만큼 화면에서 걷고, 그 무리의 첫 타격이 먼저 잡히면 그 시작 전에 도착한다.
  function march(state,now){
    const {scene,view,active,motion,stamp,run,signals,row}=state;
    const nearest=view.filter(v=>v.row===0);
    const distance=Number(scene.dataset.pathDistance);
    const opening=signals.some(c=>c.runId===run && c.distance===distance && c.arrival!==undefined);
    const key=run+':'+row+':'+distance;
    if(camera.group!==key){
      const previous=camera.run===run&&camera.row<row;
      if(camera.run!==run)posts=new Map();
      const elapsed=view[0].elapsed+(active?Math.max(0,now-stamp):0);
      const fronts=nearest.filter(v=>v.unit.dataset.front==='true');
      const wait=Math.min(...(fronts.length?fronts:nearest).map(v=>v.ready))-elapsed;
      // 이어서 보던 중 바뀐 새 묶음은 앞 장면에 밀려 준비 시각이 지났어도 처음부터 걷는다.
      // 새로고침으로 교전 중간에 돌아오면 이미 도착한 자리에서 잇는다.
      const landed=signals.some(c=>c.runId===run&&c.contact<=now);
      const next=camera.run===run||camera.run!==undefined&&+scene.dataset.pathKills===0&&!landed;

      const phase=motion&&(wait>0||next||opening)?0:1;
      const duration=Math.max(previous?Game.mapRules.approachMs:entry.ms,wait);
      const first=Math.min(...signals.filter(c=>c.runId===run&&c.contact>now&&
        nearest.some(v=>v.id===String(c.hit.enemyId))).map(c=>c.arrival ?? c.start));
      const stopAt=phase?camera.distance:(previous?camera.stopAt+spacing*(row-camera.row):camera.distance+reach(state.box,Math.max(0,Math.min(duration,first-now))));
      // 일반 고목왕전이 켬 알림과 함께 시작된 경우에만 같은 전투의 구도를 유지한다.
      const elderAutoNotice=camera.run===run?camera.elderAutoNotice:
        !!(nearest.some(v=>v.kind==='elder'&&v.boss&&v.display)&&scene.querySelector('.journey-gate[data-boss-gauge=stage]')&&
          document.querySelector('#noticeSlot:not([hidden]) > #toast.boss-auto-on'));
      Object.assign(camera,{group:key,run,row,previous,duration,phase,stopAt,left:duration,tick:now,begin:now,stepped:false,
        steps:stopAt-camera.distance,elderAutoNotice});
    }
    const elderNotice=!!camera.elderAutoNotice;
    if(scene.hasAttribute('data-elder-auto-notice')!==elderNotice)scene.toggleAttribute('data-elder-auto-notice',elderNotice);
    const closing=signals.some(c=>c.hit.defeated && c.contact<=now && now<c.contact+MonsterMotion.duration.death &&
      (!opening || c.runId!==run || c.distance!==distance));
    const dt=Math.min(100,Math.max(0,now-camera.tick));
    camera.tick=now;
    if(!motion)camera.phase=1;
    else if(active&&!closing&&camera.phase<1){
      const next=Math.min(...signals.filter(c=>c.runId===run&&c.contact>camera.begin&&
        nearest.some(v=>v.id===String(c.hit.enemyId))).map(c=>c.arrival ?? c.start));
      camera.left=Math.min(camera.left,next-now+dt);
      camera.phase=dt>=camera.left?1:camera.phase+(1-camera.phase)*dt/camera.left;
      camera.left-=dt;
    }
    const phase=camera.phase;
    const moving=active&&motion&&phase<1&&!closing;
    // 쓰러짐 대기 중에는 다음 줄을 보더라도 아직 한 걸음도 옮기지 않았다.
    if(active && !closing && phase>0 && !camera.stepped){
      camera.stepped=true;
      state.onStep?.(run,distance,now);
    }
    const approachProgress=smooth(phase);
    const remaining=camera.steps*(1-approachProgress);
    if(motion)camera.distance=camera.stopAt-remaining;
    else camera.stopAt=camera.distance;
    // 짧은 전진에서도 손과 시선은 0.41초에 한 걸음보다 빠르게 흔들리지 않는다.
    const cadence=Math.min(1,camera.duration/410/Math.max(spacing,camera.steps));
    if(active||!motion)ForestPath.setStride(moving?smooth(Math.min(phase,1-phase)*5):0,cadence);
    // 도착 직전부터 조준 여백을 모두 갱신해 하늘 이음새에도 직전의 숲이 비치게 한다.
    HuntDepth.sync('forest-march',0,moving,false,{march:true,distance:camera.distance,lookX:phase<.9?focus.x:undefined,lookY:focus.y});
    sway();
    state.moving=moving||closing&&phase<1;
    const path=PathScene.frame;
    if(!path?.rows)return;
    const next=new Map();
    for(const v of view){
      const row=Math.max(0,v.row),mates=view.filter(m=>m.row===v.row);
      v.pair=mates.length===2&&mates.every(m=>m.cell%3!==2);
      v.lunging=signals.some(c=>c.runId===run&&c.hit.side==='enemy'&&String(c.hit.enemyId)===v.id&&
        c.start<=now&&now<c.contact+165);
      v.unit.dataset.forestTravel=phase.toFixed(3);
      const post=settle(state.box,path,v,camera.stopAt+spacing*row);
      // 새 무리는 숲 안개에서 드러난다. 이미 보이던 뒤쪽 전열은 그대로 둔다.
      post.fresh=posts.get(v.id)?.fresh??(camera.previous?null:camera.group);
      next.set(v.id,post);
      v.unit.style.opacity=active&&motion&&post.fresh===camera.group&&phase<entry.seen?smooth(phase/entry.seen):'';
      project(state.box,path,v,post,remaining+spacing*row,approachProgress,motion);
    }
    posts=next;
    for(const c of signals){
      if(c.runId!==run||!Number.isInteger(c.hit.cell))continue;
      const v=view.find(v=>v.id===String(c.hit.enemyId));
      if(!v)continue;
      c.pose=v.pose;
      c.forestPoint=v.point;
      c.forestGroup=camera.group;
    }
  }
  function aim(c,W,H,movingBodyPoint){
    if(!live?.motion||!c?.forestPoint||!c.pose)return {x:0,y:0};
    const {box}=live;
    const [x,y]=movingBodyPoint(c,W,H,c.contact);
    const mid=box.forestWidth>box.forestHeight ? box.forestHeight*165/390 : box.forestHeight*.5;
    const viewTargetY=box.growth?Math.min(box.top+mid,box.h*.56):box.top+mid;
    // 시선이 알림을 피해 옮긴 교전 자리를 원래 화면 위치로 되돌리지 않게 한다.
    return {x:box.left+box.forestWidth/2-x+(c.forestPoint.combatShiftX||0),
      y:viewTargetY-y+(c.forestPoint.combatDrop||0)};
  }
  // 이 전열로 걷기 시작하는 화면 시각과 남은 걸음 시간. 다음 전열이나 다음 묶음이 아직
  // 그려지지 않았으면 앞 장면(shownAt)과 쓰러지는 모습이 끝난 뒤부터 걷는다.
  // 같은 무리의 다음 전열이 아니면 먼 길 끝에서 오는 새 무리다.
  function arrival(run,row,distance,signals,shownAt){
    if(!live?.active||!live.motion)return null;
    const death=MonsterMotion.duration.death,now=performance.now();
    const fallen=Math.max(0,...signals.filter(c=>c.hit.defeated).map(c=>c.contact+death));
    if(camera.group!==run+':'+row+':'+distance){
      const far=!(camera.run===run&&camera.row<row);
      return {far,from:Math.max(shownAt,fallen),left:far?entry.ms:Game.mapRules.approachMs};
    }
    return camera.phase<1?{far:!camera.previous,from:Math.max(now,fallen),left:camera.left}:null;
  }
  // 물건을 놓은 길의 거리와 길 중심에서의 가로 간격. 시선 이동은 숲 표면과 한 번만 합친다.
  function groundPin(arena,x,y){
    if(live?.arena!==arena)return;
    const {box}=live,path=PathScene.frame,ratio=box.forestWidth/path.width;
    const z=path.depth((y-box.top-focus.y)/ratio);
    return {distance:path.distance+z,lane:((x-box.left-focus.x)/ratio-path.center(z))/path.scale(z)};
  }
  function groundPosition(arena,pin){
    if(live?.arena!==arena)return;
    const {box}=live,path=PathScene.frame,ratio=box.forestWidth/path.width;
    const z=Math.max(1,pin.distance-path.distance);
    return [box.left+focus.x+ratio*(path.center(z)+pin.lane*path.scale(z)),
      box.top+focus.y+ratio*path.y(z)];
  }
  function follow(state,now){
    const {active,arena,motion,box,run,signals,epoch,bodyPoint,movingBodyPoint}=state;
    if(!motion){
      pan=null;
      Object.assign(focus,{x:0,y:0,id:null,contact:null});
    }else if(active){
      const cue=signals.findLast(c=>c.runId===run&&c.forestGroup===camera.group&&c.motionEpoch===epoch&&c.start<=now&&
        c.hit.side==='player'&&!c.hit.secondary&&c.hit.skill!=='bleed');
      if(cue&&cue.contact!==focus.contact){
        pan={x:focus.x,y:focus.y,start:cue.start,end:cue.contact,cue,group:camera.group};
        focus.id=cue.hit.enemyId;
        focus.contact=cue.contact;
      }else if(pan?.cue&&pan.group!==camera.group&&!state.ghosts.length){
        pan={x:focus.x,y:focus.y,start:now,end:now+Math.min(380,camera.duration*.6)};
        focus.id=focus.contact=null;
      }
      if(pan){
        if(!pan.goal||now<=pan.end||pan.width!==box.w||pan.height!==box.h){
          pan.goal=pan.cue?aim(pan.cue,box.w,box.h,movingBodyPoint):{x:0,y:0};
          // 돌진 중 맞은 적은 명중 위치에서 시선을 받아낸 뒤 선 자리로 돌아온다.
          // 그 자리에서 쓰러진 잔상은 이동시키지 않는다.
          pan.rest=pan.cue&&!pan.cue.hit.defeated?
            aim(pan.cue,box.w,box.h,c=>bodyPoint(c.pose,c.kind,box.w,box.h)):pan.goal;
          pan.width=box.w;pan.height=box.h;
        }
        const u=smooth((now-pan.start)/Math.max(1,pan.end-pan.start));
        const settle=smooth((now-pan.end-17)/160);
        focus.x=pan.x+(pan.goal.x-pan.x)*u+(pan.rest.x-pan.goal.x)*settle;
        focus.y=pan.y+(pan.goal.y-pan.y)*u+(pan.rest.y-pan.goal.y)*settle;
        if(!pan.cue&&u===1)pan=null;
      }
    }
    PathScene.frame.ensureView?.(focus.x,focus.y);
    const shift=focus.x+'px '+focus.y+'px';
    arena.style.setProperty('--mw-look',shift);
    arena.style.setProperty('--mw-x',focus.x+'px');
    arena.style.setProperty('--mw-y',focus.y+'px');
    const surface=state.forest.querySelector('.hm-forest-canvas');
    if(surface)surface.style.translate=shift;
    if(state.lastLook!==shift||state.lastPath!==PathScene.frame||state.lastBox!==box){
      state.lastLook=shift;state.lastPath=PathScene.frame;state.lastBox=box;
      state.onView?.(arena);
    }
    return active&&pan&&now<pan.end+(pan.goal.x!==pan.rest.x||pan.goal.y!==pan.rest.y?177:0);
  }

  function prepare(scene,signals,stamp,motion,epoch,canMarch,bodyPoint,movingBodyPoint,onStep,onView){
    hold();
    const forest=document.querySelector('.hm-depth[data-forest=ready]');
    const arena=scene?.querySelector('.hm-scene');
    if(!arena||!forest||!scene.hasAttribute('data-approach-row')||!window.PathScene?.frame?.bough)return;
    const row=+scene.dataset.approachRow,run=scene.dataset.pathRun,view=members(arena,row);
    if(!view.some(v=>v.row===0)||!Number.isFinite(view[0].elapsed))return;
    const active=scene.dataset.playing==='true'&&!scene.querySelector('.hm-details')&&!!canMarch?.();
    const protectGuide=view.some(v=>v.boss&&v.display&&bossCombatFrames[v.kind]);
    const protectGauge=view.some(v=>v.boss&&v.display&&(v.kind==='wyrm'||v.kind==='elder'));
    const box=geometry(arena,forest.getBoundingClientRect(),protectGuide,protectGauge);
    if(!box.w||!box.h)return;
    live={scene,arena,view,signals,stamp,motion,epoch,active,canMarch,forest,row,run,box,protectGuide,protectGauge,bodyPoint,movingBodyPoint,onStep,onView,ghosts:[]};
    march(live,performance.now());
  }

  function paint(first=false){
    if(!live||!live.arena.isConnected||document.hidden||!PathScene.frame?.bough)return hold();
    const {view,ghosts,arena,motion,signals,epoch,box,run}=live,now=performance.now();
    if(!first){
      if(!live.canMarch())return;
      march(live,now);
    }
    let animate=follow(live,now)||live.moving;
    clearBossHealthNotice(view,box);
    const narrow=window.innerWidth<=340;
    for(const v of [...view,...ghosts]){
      const {unit,pixels,id}=v;
      const inset=fitSideArt(v,box,narrow);
      // An inset side attack can cross a neighbour. Keep its hands in front
      // during the attack without moving either slot.
      if(inset&&v.lunging)unit.style.zIndex='16';
      else if(!v.ghost&&v.row===0&&String(focus.id)===id)unit.style.zIndex='15';
      if(v.point)mask(v,PathScene.frame,box);
      if(!pixels||unit.dataset.fallen==='true')continue;
      const cue=motion&&signals.findLast(c=>{
        if(c.motionEpoch!==epoch||c.kind!=='wolf'||String(c.hit.enemyId)!==id)return false;
        const h=c.hit,age=now-c.contact;
        if(v.ghost)return c.key===unit.dataset.monsterGhost&&age>=0&&age<220;
        if(c.runId!==run)return false;
        return h.side==='enemy'?age>=-135&&age<165:
          !h.defeated&&h.damage>0&&h.result!=='miss'&&!c.bleedOnly&&age>=0&&age<(h.critical||h.result==='critical'?240:220);
      });
      if(cue){
        action(unit,pixels,cue,now);
        animate=true;
      }else if(v.ghost)pixels.style.opacity='0';
      else display(unit,pixels,'idle',2);
    }
    if(animate&&live.active)raf=requestAnimationFrame(()=>paint());
  }
  function sync(scene,signals){
    if(!live||live.scene!==scene)return;
    const {arena,forest}=live;
    for(const unit of arena.querySelectorAll('.hm-monster-ghost')){
      const cue=signals.find(c=>c.key===unit.dataset.monsterGhost);
      if(cue)live.ghosts.push({unit,ghost:true,id:unit.dataset.monsterUnit,point:cue.forestPoint,
        pose:cue.pose,cell:cue.hit.cell,display:window.ForestActorPacks?.displayFor?.(cue.kind),
        pixels:unit.querySelector('.mw-pixels')});
    }
    paint(true);
    if(!observer){
      observer=new ResizeObserver(()=>{
        if(!live)return;
        const box=geometry(live.arena,live.forest.getBoundingClientRect(),live.protectGuide,live.protectGauge);
        if(!box.w||!box.h)return;
        live.box=box;
        cancelAnimationFrame(raf);
        paint();
      });
      observer.observe(forest);
    }
  }
  return {creature,prepare,sync,aim,arrival,hold,focus,groundPin,groundPosition};
})();
