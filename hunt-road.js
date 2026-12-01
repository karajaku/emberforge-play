/* Reproject the painted road as a ground plane at the camera's current trail distance. */
const HuntRoad = (() => {
  const horizon = .43;
  const nearestDepth = 24;
  let surface, canvas, context, texture;
  let distance = 0, drawnDistance;

  function draw() {
    if (!context || !texture.naturalWidth || !surface.classList.contains('hm-road-projected')) return;
    const width = Math.ceil(surface.clientWidth / 3), height = Math.ceil(surface.clientHeight / 3);
    if (!width || !height) return;
    if (canvas.width === width && canvas.height === height && drawnDistance === distance) return;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      context.imageSmoothingEnabled = false;
    }
    drawnDistance = distance;
    const {naturalWidth: sourceWidth, naturalHeight: sourceHeight} = texture;
    const firstRow = Math.floor(horizon * height);
    context.clearRect(0,0,width,height);
    context.drawImage(texture,0,0,sourceWidth,firstRow/height*sourceHeight,0,0,width,firstRow);
    for (let y = firstRow; y < height; y++) {
      const below = (y+.5)/height-horizon;
      const depth = Math.max(0,below)/(1-horizon);
      const magnification = 1+distance*depth/nearestDepth;
      const sampleY = Math.min(sourceHeight-1,Math.floor((horizon+below/magnification)*sourceHeight));
      const span = sourceWidth/magnification;
      context.drawImage(texture,(sourceWidth-span)/2,sampleY,span,1,0,y,width,1);
    }
    surface.classList.add('hm-road-ready');
  }

  function paint(element, at) {
    if (!canvas) {
      surface = element;
      canvas = document.createElement('canvas');
      canvas.className = 'hm-road-canvas';
      surface.append(canvas);
      context = canvas.getContext('2d');
      texture = new Image();
      texture.addEventListener('load',draw,{once:true});
      texture.src = 'assets/hunt/moss-march-ground.webp';
    }
    distance = at;
    draw();
  }

  return {paint};
})();
