'use strict';

// MW17 · 앞쪽 길의 접선으로 시선을 정하고 햇빛, 먼 군락, 길가의 나무를 다른 깊이에 둔다.
window.PathScene=(()=>{
  let frame=null;
  const smooth=n=>{
    const t=Math.min(1,Math.max(0,n));
    return t*t*(3-2*t);
  };
  // 나무별 원화(46×336)의 갈림점과 가지 방향. 맨 위에는 줄기 끝의 좌우 접점이 있다.
  // MW20 · 줄기의 단면을 덮는 윗갈래(그림, x, y, 기울기, 배율)와
  // 곁가지가 왼쪽·오른쪽으로 뻗는 갈림점(x,y 두 쌍).
  const tops=[[0,23,52,-0.65,1.2],[3,23,50,0.55,1.3],[1,23,50,0.85,1.3],[4,23,50,-0.55,1.3]];
  // 윗잎 아래로 숨길 줄기 끝의 길이(원화 픽셀). 이보다 아래의 껍질은 가지 앞에 온다.
  const underLeaves=[44,43,44,45];
  const joints=[
    [[19,65,23,74],[15,122,24,141],[16,180,28,165]],
    [[20,66,25,75],[18,129,28,147],[16,180,27,180]],
    [[20,68,26,72],[17,124,28,119],[16,174,28,174]],
    [[20,81,24,66],[17,140,28,136],[16,184,28,184]]
  ];

  function create(assets,variation){
    const ground=window.ForestPath?.ground(assets);
    if(!ground)return null;
    return function draw(ctx,distance,W,H,lookX,lookY=0,f=ForestPath.frame(distance,W,H)){
      // 1인칭 조준은 시선을 옮길 뿐 길의 폭이나 전진 거리를 바꾸지 않는다.
      const sidePad=W/2,up=Math.ceil(H*.12),down=Math.ceil(H*.20);
      const canvas=ctx.canvas;
      const resized=canvas.width!==W+2*sidePad||canvas.height!==H+up+down;
      if(resized){
        canvas.width=W+2*sidePad;
        canvas.height=H+up+down;
        Object.assign(canvas.style,{position:'absolute',left:-sidePad/2+'px',top:-up/2+'px',
          width:canvas.width/2+'px',height:canvas.height/2+'px'});
        ctx.imageSmoothingEnabled=false;
      }
      ctx.save();
      ctx.translate(sidePad,up);
      frame=f;
      // 하늘과 가로 화면은 높이를 유지한다. 정면에서는 2배 캔버스 보간 폭만,
      // 위아래로 조준하는 동안에는 직전 시선보다 화면 높이의 2%를 더 그린다.
      let band;
      if(!resized&&Number.isFinite(lookX)&&Number.isFinite(lookY)&&ground.accelerated()){
        const guard=Math.ceil(W*.06),vertical=lookY===0?2:Math.ceil(H*.02);
        const origin=Math.max(-sidePad,Math.min(sidePad,Math.round(-2*lookX)));
        const left=Math.max(-sidePad,origin-guard),right=Math.min(W+sidePad,origin+W+guard);
        const y0=Math.max(-up,Math.min(down,Math.round(-2*lookY)));
        const top=-up,bottom=H>W?Math.min(H+down,y0+H+vertical):H+down;
        band={left,width:right-left,top,bottom};
        ctx.beginPath();
        ctx.rect(left,top,band.width,bottom-top);
        ctx.clip();
        // 새 시선은 적의 발 위치 계산 뒤 확정된다. 여유를 넘으면 이동 전에 같은 눈높이로 복원한다.
        f.ensureView=(x,y=0)=>{
          const insideX=Number.isFinite(x)&&-2*x>=left+2&&W-2*x<=right-2;
          // 아래쪽만 벗어나면 아직 그리지 않은 발밑만 채운다. 하늘을 두 번 합성하지 않는다.
          if(insideX){
            if(band.bottom===H+down||H-2*y<=band.bottom-2)return;
            ctx.save();
            ctx.beginPath();
            ctx.rect(left+sidePad,up+bottom,band.width,H+down-bottom);
            ctx.clip();
            draw(ctx,distance,W,H,undefined,0,f);
            ctx.restore();
            band.bottom=H+down;
            return;
          }
          delete f.ensureView;
          draw(ctx,distance,W,H,undefined,0,f);
        };
      }
      const horizon=f.horizon, skyX=-f.turn*.054*H+f.eye.x*.18;
      const groveX=-f.turn*.098*H+f.eye.x*.47;
      const rows=[];
      // 돌문 아래의 직선 길은 보여 주지 않고 나뭇잎 사이로 비치는 빛까지만 이용한다.
      const size=(horizon+.1*H)/113;
      const width=assets.sky.width*size;
      const left=W/2+skyX-width*.44;
      ctx.globalAlpha=1;
      for(let i=Math.floor((-left-sidePad)/width);left+i*width<W+sidePad;i++){
        const x=left+i*width;
        ctx.save();
        if(i%2)ctx.transform(-1,0,0,1,2*x+width,0);
        ctx.drawImage(assets.sky,0,0,assets.sky.width,113,x,0,width,113*size);
        if(up){
          ctx.scale(1,-1);
          ctx.drawImage(assets.sky,0,0,assets.sky.width,113,x,0,width,113*size);
        }
        ctx.restore();
      }
      // 먼 숲은 빛이 닿은 틈을 열어 두고, 좌우의 서로 다른 수관 실루엣이 그 틈을 지나간다.
      const step=.135*H,middle=W/2+groveX;
      for(let i=Math.floor((-middle-sidePad)/step)-1;i*step<W+sidePad-middle+step;i++){
        const key=7*i+223;
        const image=assets.grove[(i+4001)%4];
        const h=H*(.165+variation(key)*.086-(i===0 ? .063 : 0));
        const w=h*image.width/image.height;
        const x=middle+(i+.33*variation(key+1)-.16)*step-w/2;
        const y=horizon+H*.087-h;
        ctx.globalAlpha=.33+variation(key+2)*.2;
        ctx.drawImage(image,x,y,w,h);
      }
      ctx.globalAlpha=1;
      ground(ctx,f,sidePad,down,band);
      // 모든 그림은 땅의 폭을 단위로 삼고 세로 길이는 원화의 종횡비에서만 얻는다.
      function add(kind,index,side,z,offset,breadth,lift=0,label){
        if(z<=1||z>88)return;
        let tile=index%assets[kind].length;
        // MW18 · 쓰러진 돌과 이끼 기둥은 해당 굽이에서만 만난다.
        if(kind==='bank'&&!label&&(tile===7||tile===4))tile--;
        const image=assets[kind][tile];
        const scale=f.scale(z),w=scale*breadth,h=w*image.height/image.width;
        const baseX=f.center(z)+offset*scale,baseY=f.y(z);
        const x=baseX-w/2,y=baseY-h-lift*scale;
        const pad=label?.angle?w*(kind==='bough'?1:.65):0;
        if(x>=W+sidePad+pad||x+w<=-sidePad-pad||y>=H+down+pad||y+h<=-up-pad)return;
        const opacity=(kind==='bank'?smooth((57-z)/22):.2+.8*smooth((64-z)/32))*smooth((88-z)/28);
        const row={kind,id:kind+side+'-'+index,image,z,side,offset,baseX,baseY,x,y,w,h,opacity,...label};
        rows.push(row);
        return row;
      }
      function tree(n,side,z,trunk,breadth,gate){
        const key=n*17+(side>0?9:0),j=joints[n%4];
        function bough(slot,tile,tx,ty,span,angle=0){
          const img=assets.bough[tile],pin=tile%2?img.width-4:4,pinY=img.height-4;
          const w=breadth*span,offset=side*trunk+breadth*(tx-23)/46;
          const rise=breadth*(336-ty)/46;
          return add('bough',n*18+slot*6+tile,side,z,offset+w*(.5-pin/img.width),w,
            rise-w*(img.height-pinY)/img.width,{branch:n,slot,tile,pin,pinY,tx,ty,angle});
        }
        // 밑동의 절단면은 줄기 뒤에 묻는다. 가까운 굵은 나무의 곁가지는
        // 낮은 갈림점에서도 보이지만 지면의 표식까지 내려가지는 않는다.
        const wide=breadth>.32,inner=side<0?2:0,outer=2-inner;
        const high=j[wide?1:0],low=j[wide?2:1];
        const form=Math.floor(variation(key+3)*3);
        bough(1,form*2+(side<0?1:0),high[outer],high[outer+1],1.48+variation(key+5)*.48);
        // 가지 접점까지의 높이를 최소한 지면 폭의 56/46로 잡아
        // 나무 바로 옆을 지날 때 잎이 시야 위로 빠지게 한다.
        const y=Math.min(low[inner+1],336-56/breadth);
        bough(2,((form+1)%3)*2+(side>0?1:0),low[inner],y,Math.min(trunk*.8/breadth,1.29+variation(key+7)*.37));
        const [tile,tx,ty,angle,ratio]=tops[n%4];
        const top=bough(0,tile,tx,ty,assets.bough[tile].width*ratio/46,angle);
        const stem=add('tree',n,side,z,side*trunk,breadth,0,gate);
        if(top&&stem){
          const line=Math.round(stem.y+underLeaves[n%4]*stem.w/stem.image.width);
          if(line>-up){
            stem.cut=line;
            top.tip=stem;
          }
        }
      }
      // 굽이 안쪽의 한 고목이 뒤쪽 길가를 가린다. 같은 월드 좌표를
      // 통과하는 동안 시차와 실제 그림의 투명 영역만으로 뒤쪽이 드러난다.
      const bends=[];
      {
        for(let i=Math.max(0,Math.floor((distance-44)/25));20+i*25<distance+88;i++){
          const side=i%2?1:-1, gate=20+i*25, landmark=gate+24;
          bends.push({side,gate,landmark});
          const name=['log','stone'][i];
          const trunk=side<0?.50:.45;
          tree(10000+i*4+(name?3:i%4),side,gate-distance,trunk,side<0?.39:.36,name&&{gate:name});
          add('bank',9000+9*i+(side<0?2:8),side,gate-distance-.2,side*(trunk+.03),.40);
          add('bank',9000+9*i+(side<0?6:2),side,gate-distance-.64,side*(trunk-.135),.25);
          add('bank',9000+9*i+[7,4,2,5][i%4],side,landmark-distance,side<0?-.29:.235,side<0?.29:.31,0,name&&{landmark:name});
        }
      }
      for(const side of [-1,1]){
        const right=side>0;
        // 한 칸의 가장 먼 풀이 다음 칸의 시작을 지나도 뿌리까지 지나친 뒤에만 제외한다.
        for(let i=Math.max(0,Math.floor(distance/8)-1);i*8<distance+88;i++){
          const key=11*i+(right?3:0);
          const z=i*8+(right?1:5)+variation(key+8)*4.5-distance;
          const n=7*i+(right?5:2);
          const trunk=.476+.19*variation(key+4);
          const breadth=.235+.093*variation(key+2);
          // 같은 지점의 나무·수관·식생은 뿌리 위치를 맞춘다. 수관 높이와 양쪽 간격은 엇갈린다.
          const inside=bends.some(b=>b.side===side && z+distance>b.gate-7 && z+distance<b.landmark+3);
          const clearing=inside||variation(key+9)<.23;
          // 군락 원화는 밑이 잘려 있어 수평선에만 쓴다. 가까운 옆길은 뿌리가 온전히 보이는 고목을 쓴다.
          const outer=.91+.46*variation(key+7);
          const bark=.286+.083*variation(key);
          tree(n+1,side,z+2.6,outer,bark);
          add('bank',n+3,side,z+2.6,side*outer,bark*1.8);
          {
            const fringe=1.93+.68*variation(key+5);
            tree(n+39,side,z+5.4,fringe,bark);
            add('bank',n+45,side,z+5.4,side*fringe,bark*1.6);
          }
          if(!clearing){
            tree(n,side,z,trunk,breadth);
            add('bank',n,side,z,side*trunk,breadth*1.31);
          }
          add('bank',n+2,side,z+1.35,side*(.64+.09*variation(key+6)),.46);
          if(!inside)add('bank',n+1,side,z+3.6,side*(.36+.074*variation(key+3)),.18+.072*variation(key+10));
        }
      }
      rows.sort((a,b)=>b.z-a.z);
      // 같은 정수 경계에서 줄기를 나눠 반투명한 원경에서도 틈이나 이중 음영을 피한다.
      function stemPart(ctx,{image,x,y,w,h},start,end){
        ctx.save();
        ctx.beginPath();
        ctx.rect(-sidePad,start,W+2*sidePad,end-start);
        ctx.clip();
        ctx.drawImage(image,x,y,w,h);
        ctx.restore();
      }
      // 숲과 늑대의 가림 판정은 같은 프레임의 위치·회전·줄기 경계를 공유한다.
      function drawRow(ctx,row){
        const {image,x,y,w,h,pin,pinY=13,angle,tip,cut}=row;
        if(tip)stemPart(ctx,tip,-up,tip.cut);
        if(cut!==undefined)return stemPart(ctx,row,cut,H+down);
        if(angle){
          const unit=w/image.width;
          ctx.save();
          ctx.translate(x+pin*unit,y+pinY*unit);
          ctx.rotate(angle);
          ctx.drawImage(image,-pin*unit,-pinY*unit,w,h);
          ctx.restore();
        }else ctx.drawImage(image,x,y,w,h);
      }
      for(const row of rows){
        if(band&&!row.angle&&!row.tip&&(row.x+row.w<band.left-1||row.x>band.left+band.width+1||
          row.y+row.h<band.top-1||row.y>band.bottom+1))continue;
        ctx.globalAlpha=row.opacity;
        drawRow(ctx,row);
      }
      ctx.restore();
      f.rows=rows;
      f.drawRow=drawRow;
    };
  }
  function variation(i){
    let n=Math.imul(i^0x4e37,0x45d9f3b);
    n=Math.imul(n^(n>>>16),0x45d9f3b);
    return ((n^(n>>>16))>>>0)/4294967296;
  }

  const assetUrl=name=>'assets/hunt/forest/'+name+'.png?v=3.67.0';

  // 현재 숲을 구성하는 그림을 모두 읽은 뒤 한 캔버스에 합성한다.
  async function mount(host){
    async function load(name){
      const image=new Image();
      image.src=assetUrl(name);
      await image.decode();
      return image;
    }
    const assets={},counts={tree:4,grove:4,bank:9,bough:6};
    await Promise.all([
      ...['sky','ground','under'].map(async key=>{assets[key]=await load(key);}),
      ...Object.entries(counts).map(async ([key,n])=>{
        assets[key]=await Promise.all(Array.from({length:n},(_,i)=>load(key+i)));
      })
    ]);
    const draw=create(assets,variation);
    if(!draw)return null;
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{alpha:false});
    if(!ctx)return null;
    canvas.className='hm-forest-canvas';
    host.append(canvas);
    return (distance,width,height,lookX,lookY)=>{
      if(width&&height)draw(ctx,distance,width*2,height*2,lookX,lookY);
    };
  }
  return {mount,assetUrl,get frame(){return frame;}};
})();
