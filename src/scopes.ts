export type ScopeData = { channels: number[][]; clipping: number; width: number; height: number; pixels: Uint8ClampedArray };
const spectral = ['#cd644d','#8cb38a','#6f8fca','#d7d1c0'];

export function makeScopeReader() {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', {willReadFrequently:true})!;
  return (source: HTMLCanvasElement): ScopeData => {
    const width=160,height=Math.round(width*source.height/source.width);
    if (canvas.width!==width || canvas.height!==height) {canvas.width=width;canvas.height=height;}
    ctx.drawImage(source,0,0,width,height);
    const rgba=ctx.getImageData(0,0,width,height).data;
    const channels:number[][]=Array.from({length:4},()=>Array(64).fill(0));
    const pixels=new Uint8ClampedArray(rgba.length);
    let clipped=0;
    for(let i=0;i<rgba.length;i+=4){
      const y=rgba[i]*.2126+rgba[i+1]*.7152+rgba[i+2]*.0722;
      channels[0][rgba[i]>>2]++;channels[1][rgba[i+1]>>2]++;channels[2][rgba[i+2]>>2]++;channels[3][Math.floor(y)>>2]++;
      if(y>255*.98){
        clipped++;
        const diagonal=(i/4%width+Math.floor(i/4/width))%10<5;
        if(diagonal){pixels[i]=247;pixels[i+1]=165;pixels[i+2]=96;pixels[i+3]=215;}
      }
    }
    return {channels,clipping:clipped/(width*height),width,height,pixels};
  };
}

export function drawHistogram(canvas: HTMLCanvasElement,data: ScopeData,rgb: boolean) {
  const ctx=canvas.getContext('2d')!;
  canvas.width=480;canvas.height=110;
  const width=480,height=110;
  ctx.clearRect(0,0,width,height);
  ctx.strokeStyle='#333436';ctx.lineWidth=1;
  for(let i=0;i<=4;i++){
    ctx.beginPath();ctx.moveTo(width*i/4,0);ctx.lineTo(width*i/4,height);ctx.stroke();
  }
  for(let i=1;i<=3;i++){
    ctx.beginPath();ctx.moveTo(0,height*i/4);ctx.lineTo(width,height*i/4);ctx.stroke();
  }
  const peak=Math.max(1,...data.channels.flat());
  for(const channel of rgb?[0,1,2]:[3]){
    ctx.beginPath();ctx.moveTo(0,height);
    data.channels[channel].forEach((value,i)=>ctx.lineTo(i/63*width,height-3-Math.sqrt(value/peak)*(height-8)));
    ctx.lineTo(width,height);ctx.closePath();
    ctx.fillStyle=spectral[channel]+'35';ctx.strokeStyle=spectral[channel]+'dd';ctx.lineWidth=1.6;
    ctx.fill();ctx.stroke();
  }
}
