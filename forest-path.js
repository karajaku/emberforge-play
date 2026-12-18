'use strict';

// MW17 · 거리는 시연의 보행 시계 단위, 좌표는 호출자가 지정한 화면의 픽셀이다.
// 카메라 바로 앞의 길을 접선에 맞춘다. 발밑은 항상 중앙이고 시선 너머의 길만 굽는다.
window.ForestPath=(()=>{
  const near=9, skyline=.36, span=195/422*1.52;
  const period=488*near*span/(195*(1-skyline)); // 하단의 원화 한 칸을 정사각형으로 유지
  const mossPeriod=period*2*206/488; // 이끼는 위아래로 반사한 한 쌍에서 이어진다.
  let strength=0,cadence=1;
  // MW19 · 한 걸음마다 눈높이가 한 번 변하고 좌우 체중 이동은 두 걸음에 한 번이다.
  function step(distance,height,gain){
    const a=Math.PI*distance*cadence,hand=a-.44;
    const scale=height/844*gain;
    return {gain,x:1.35*Math.sin(a)*scale,y:-1.8*Math.sin(2*a)*scale,
      handX:3.4*Math.sin(hand)*gain,handY:-3.6*Math.sin(2*hand)*gain,
      turn:.85*Math.sin(hand-.12)*gain};
  }
  function winding(s){
    const a=s*Math.PI/25;
    return (2.45+.32*Math.sin(s*.082))*Math.sin(a+.24*Math.sin(a*.61));
  }
  function frame(distance,width,height,gain=strength){
    const heading=.42*(winding(distance+.05)-winding(distance-.05))/.1;
    const eye=step(distance,height,gain),origin=winding(distance);
    // 눈높이가 달라져도 수평선은 고정한다. 가까운 발밑에서만 상하 변위가 온전히 보인다.
    const horizon=skyline*height;
    const range=(height-horizon+eye.y)*near;
    return {
      distance,width,height,horizon,near,period,bough:true,eye,turn:heading/.17,
      center(z){
        const ahead=z-near;
        return width/2+eye.x+(winding(distance+ahead)-origin-heading*ahead)*(height-horizon)/z;
      },
      scale:z=>height*span*near/z,
      y:z=>horizon+range/z,
      depth:y=>range/Math.max(y-horizon,.0001)
    };
  }

  // 한 행의 중심을 16비트로 전달한다. 나무와 지면이 서로 다른 곡선을 계산하지 않는다.
  const vertex=`
    attribute vec2 corner;
    void main(){gl_Position=vec4(corner,0.,1.);}
  `;
  const fragment=`
    precision highp float;
    uniform sampler2D road, floorMap, axis;
    uniform vec2 pixels;
    uniform vec2 phase;
    uniform float nearZ, tileDepth, spanRatio, depthPixels,eyeY;
    // 가까운 무늬는 칸 안의 색을 살리고 경계에서만 이웃 픽셀과 부드럽게 잇는다.
    vec2 texel(vec2 uv,vec2 size,float t){
      vec2 coord=uv*size-.5;
      vec2 part=fract(coord);
      return (floor(coord)+.5+mix(part,smoothstep(.23,.77,part),smoothstep(.36,.83,t)))/size;
    }
    vec3 distant(vec2 uv,float stepY){
      vec2 delta=vec2(0.,stepY*.33);
      return (texture2D(road,uv+delta).rgb+texture2D(road,uv-delta).rgb)*.5;
    }
    void main(){
      vec2 p=gl_FragCoord.xy/pixels;
      vec2 pair=texture2D(axis,vec2(.5,p.y)).rg;
      float center=dot(pair,vec2(256.,1.))/257.;
      float t=max(.0001,(depthPixels-gl_FragCoord.y)/(depthPixels+eyeY));
      float z=nearZ/t;
      float across=(p.x-center)/(t*spanRatio);
      float along=(z-nearZ)/tileDepth;
      float edge=smoothstep(.435,.50,abs(across));
      float footprint=z/((depthPixels+eyeY)*t*tileDepth);
      float fade=smoothstep(.002,.011,footprint);
      // 길과 이끼는 한 단계의 선형 필터만 쓴다. 가중치 0인 항만 생략한다.
      vec3 verge=vec3(0.),avg=vec3(0.);
      if(edge>0.){
        vec2 forestUV=vec2(across*195./180.+.5,-phase.y-along*488./206.);
        verge=texture2D(floorMap,texel(abs(mod(forestUV,2.)-1.),vec2(180.,206.),t)).rgb;
      }
      // 가중치 1에서도 mix의 반올림을 보존하려면 첫 번째 색이 필요하다.
      vec2 uv=vec2(.5+across,1.-fract(phase.x+along));
      vec3 path=texture2D(road,texel(uv,vec2(195.,488.),t)).rgb;
      if(fade>0.)avg=distant(uv,footprint);
      float mirror=smoothstep(-.16,.16,-sin(3.14159265*(phase.x+along)));
      if(mirror>0.){
        vec2 flipped=vec2(1.-uv.x,uv.y);
        path=mix(path,texture2D(road,texel(flipped,vec2(195.,488.),t)).rgb,mirror);
        if(fade>0.)avg=mix(avg,distant(flipped,footprint),mirror);
      }
      vec3 colour=mix(path,verge,edge);
      colour=mix(colour,mix(avg,vec3(.0902,.1765,.1490),edge),fade*.62);
      float fog=1.-smoothstep(.065,.305,t);
      colour=mix(colour,vec3(.1255,.2863,.2863),.84*fog);
      float alpha=smoothstep(0.,.125,t);
      gl_FragColor=vec4(colour*alpha,alpha);
    }
  `;
  function acceleratedGround(assets,onLost){
    const surface=document.createElement('canvas');
    try{
      const gl=surface.getContext('webgl',{antialias:false,depth:false,stencil:false});
      if(!gl)return null;
      const program=gl.createProgram();
      function attach(type,source){
        const shader=gl.createShader(type);
        gl.shaderSource(shader,source);
        gl.compileShader(shader);
        if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program,shader);
        gl.deleteShader(shader);
      }
      attach(gl.VERTEX_SHADER,vertex);
      attach(gl.FRAGMENT_SHADER,fragment);
      gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      const location=name=>gl.getUniformLocation(program,name);
      const pos=gl.getAttribLocation(program,'corner');
      gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
      gl.enableVertexAttribArray(pos);
      gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
      const target=gl.TEXTURE_2D;
      function texture(unit,name,image){
        gl.activeTexture(gl.TEXTURE0+unit);
        gl.bindTexture(target,gl.createTexture());
        for(const wrap of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(target,wrap,gl.CLAMP_TO_EDGE);
        for(const filter of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(target,filter,image?gl.LINEAR:gl.NEAREST);
        if(image)gl.texImage2D(target,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
        gl.uniform1i(location(name),unit);
      }
      texture(0,'road',assets.ground);
      texture(1,'floorMap',assets.under);
      texture(2,'axis');
      gl.uniform1f(location('tileDepth'),period);
      gl.uniform1f(location('nearZ'),near);
      const phase=location('phase'),pixels=location('pixels'),spanRatio=location('spanRatio');
      const eyeY=location('eyeY');
      let rows;
      surface.addEventListener('webglcontextlost',onLost,{once:true});
      return function draw(ctx,f,padX=0,bottom=0,band){
        if(gl.isContextLost())return false;
        // 조준 중 드러날 옆길과 발밑까지 같은 눈높이·원근으로 투영한다.
        const top=Math.round(f.horizon),w=f.width+2*padX,h=f.height+bottom-top;
        gl.uniform1f(eyeY,f.eye.y-bottom);
        if(!rows||surface.width!==w||surface.height!==h){
          surface.width=w;surface.height=h;
          gl.viewport(0,0,w,h);
          gl.uniform2f(pixels,w,h);
          gl.uniform1f(location('depthPixels'),f.height*(1-skyline)+bottom);
          gl.uniform1f(spanRatio,f.scale(near)/w);
          rows=new Uint8Array(h*4);
          gl.texImage2D(target,0,gl.RGBA,1,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
        }
        for(let y=0;y<h;y++){
          const z=f.depth(f.height+bottom-y-.5);
          const code=Math.round(65535*Math.min(1,Math.max(0,(f.center(z)+padX)/w)));
          rows[4*y]=code>>8;
          rows[4*y+1]=code&255;
        }
        gl.texSubImage2D(target,0,0,0,1,h,gl.RGBA,gl.UNSIGNED_BYTE,rows);
        const cycle=2*period;
        gl.uniform2f(phase,(f.distance%cycle)/period,2*(f.distance%mossPeriod)/mossPeriod);
        // 지면은 수평선에서 시작한다. 캔버스는 위에서, WebGL은 아래에서 행을 센다.
        if(band){
          const {left,width}=band;
          const sy=Math.max(0,(band.top??top)-top);
          const height=Math.min(h,(band.bottom??(top+h))-top)-sy;
          gl.enable(gl.SCISSOR_TEST);
          gl.scissor(left+padX,h-sy-height,width,height);
          gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
          gl.disable(gl.SCISSOR_TEST);
          ctx.drawImage(surface,left+padX,sy,width,height,left,top+sy,width,height);
        }else{
          gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
          ctx.drawImage(surface,-padX,top);
        }
        return true;
      };
    }catch(error){
      console.warn('숲길 지면 초기화 실패',error);
      return null;
    }
  }
  function softwareGround(assets){
    const surface=document.createElement('canvas');
    const context=surface.getContext('2d');
    function texture(image){
      surface.width=image.width;
      surface.height=image.height;
      context.drawImage(image,0,0);
      return context.getImageData(0,0,image.width,image.height);
    }
    const road=texture(assets.ground), verge=texture(assets.under);
    const fract=value=>value-Math.floor(value);
    const mirror=value=>Math.abs(2*fract(value/2)-1);
    const smooth=(min,max,value)=>{
      const t=Math.max(0,Math.min(1,(value-min)/(max-min)));
      return t*t*(3-2*t);
    };
    let raster;
    return function draw(ctx,f,padX,bottom){
      // 합성은 같은 카메라의 좌표를 쓰고, 지면 텍스처만 낮은 해상도로 계산한다.
      const top=Math.round(f.horizon), width=f.width+2*padX, height=f.height+bottom-top;
      const reduction=Math.max(6,width/320,height/320);
      const w=Math.ceil(width/reduction), h=Math.ceil(height/reduction);
      if(raster?.width!==w || raster?.height!==h){
        surface.width=w;
        surface.height=h;
        raster=context.createImageData(w,h);
      }
      const pixels=raster.data;
      const roadPhase=(f.distance%(2*period))/period, mossPhase=2*(f.distance%mossPeriod)/mossPeriod;
      for(let y=0;y<h;y++){
        const z=f.depth(top+(y+.5)*height/h), t=near/z;
        const acrossStep=width/(w*f.scale(z));
        const start=(.5*width/w-padX-f.center(z))/f.scale(z);
        const along=(z-near)/period, tile=roadPhase+along;
        const roadRow=Math.min(road.height-1,Math.floor((1-fract(tile))*road.height))*road.width;
        const vergeRow=Math.min(verge.height-1,Math.floor(mirror(-mossPhase-along*488/206)*verge.height))*verge.width;
        const fog=.84*(1-smooth(.065,.305,t));
        const alpha=Math.round(255*smooth(0,.125,t));
        const flip=Math.floor(tile)%2!==0;
        for(let x=0;x<w;x++){
          const across=start+x*acrossStep, edge=smooth(.435,.50,Math.abs(across));
          const roadU=.5+(flip?-across:across);
          const roadPixel=4*(roadRow+Math.max(0,Math.min(road.width-1,Math.floor(roadU*road.width))));
          const vergeU=mirror(across*195/180+.5);
          const vergePixel=4*(vergeRow+Math.min(verge.width-1,Math.floor(vergeU*verge.width)));
          const offset=4*(y*w+x);
          pixels[offset]=(road.data[roadPixel]*(1-edge)+verge.data[vergePixel]*edge)*(1-fog)+32*fog;
          pixels[offset+1]=(road.data[roadPixel+1]*(1-edge)+verge.data[vergePixel+1]*edge)*(1-fog)+73*fog;
          pixels[offset+2]=(road.data[roadPixel+2]*(1-edge)+verge.data[vergePixel+2]*edge)*(1-fog)+73*fog;
          pixels[offset+3]=alpha;
        }
      }
      context.putImageData(raster,0,0);
      ctx.drawImage(surface,-padX,top,width,height);
    };
  }
  function ground(assets){
    let accelerated=acceleratedGround(assets,()=>{accelerated=null;});
    let software;
    const draw=(ctx,f,padX,bottom,band)=>{
      if(accelerated?.(ctx,f,padX,bottom,band))return;
      accelerated=null;
      software ??= softwareGround(assets);
      software(ctx,f,padX,bottom);
    };
    draw.accelerated=()=>!!accelerated;
    return draw;
  }
  return {frame,ground,setStride(value,rate=1){strength=value;cadence=rate;}};
})();
