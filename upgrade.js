// Offline first-degree geomagnetic field approximation, NOT the full WMM.
function magneticEstimate(){const t=date(),yr=t.getUTCFullYear()+(t-Date.UTC(t.getUTCFullYear(),0,1))/(Date.UTC(t.getUTCFullYear()+1,0,1)-Date.UTC(t.getUTCFullYear(),0,1)),dt=yr-2025;const g=-29351.8+12*dt,h=-1410.8+9.7*dt,j=4545.4-21.5*dt;const n=-g*cos(LAT)+(h*cos(LNG)+j*sin(LNG))*sin(LAT),e=h*sin(LNG)-j*cos(LNG);$('decl').value=atan(e,n).toFixed(2);$('magstatus').textContent='Offline degree-1 dipole estimate only; potentially large local errors. Full WMM2025 not included.'+(yr<2025||yr>=2030?' Outside 2025–2030 epoch.':'');}
let lastMag='';function autoMag(){let k=[LAT,LNG,date().getUTCFullYear(),date().getUTCMonth()].join();if(k!==lastMag){lastMag=k;magneticEstimate()}}
// Real bright stars: approximate J2000 RA degrees, declination, magnitude.
const brightStars=[[101.287,-16.716,-1.46,'Sirius'],[95.988,-52.696,-.74,'Canopus'],[213.915,19.182,-.05,'Arcturus'],[279.235,38.784,.03,'Vega'],[79.172,45.998,.08,'Capella'],[78.634,-8.202,.13,'Rigel'],[114.825,5.225,.34,'Procyon'],[88.793,7.407,.5,'Betelgeuse'],[24.429,-57.237,.46,'Achernar'],[210.956,-60.373,.61,'Hadar'],[297.696,8.868,.77,'Altair'],[186.65,-63.099,.77,'Acrux'],[68.98,16.509,.85,'Aldebaran'],[247.352,-26.432,.96,'Antares'],[201.298,-11.161,.98,'Spica'],[116.329,28.026,1.14,'Pollux'],[344.413,-29.622,1.16,'Fomalhaut'],[310.358,45.28,1.25,'Deneb'],[152.093,11.967,1.35,'Regulus'],[37.95,89.264,1.98,'Polaris'],[165.932,61.751,1.79,'Dubhe'],[165.46,56.382,2.37,'Merak'],[178.458,53.695,2.44,'Phecda'],[183.856,57.033,3.31,'Megrez'],[193.507,55.96,1.77,'Alioth'],[200.981,54.925,2.23,'Mizar'],[206.885,49.313,1.86,'Alkaid'],[85.19,-1.943,1.74,'Alnitak'],[84.053,-1.202,1.69,'Alnilam'],[83.002,-.299,2.23,'Mintaka']];

const catalogueKey = 'sky-catalog-v4';
const catalogueUrl = 'https://raw.githubusercontent.com/ofrohn/d3-celestial/master/data/';
const datasets = ['stars.6.json', 'constellations.lines.json', 'constellations.bounds.json', 'constellations.json'];
let stars = brightStars;
let lines = [];
let bounds = [];
let labels = [];
let fullCatalogue = false;

function showCatalogue(data) {
  const catalogueStars = data?.[0].features.map(feature => [
    ...feature.geometry.coordinates, Number(feature.properties.mag), feature.properties.name || ''
  ]).filter(star => Number.isFinite(star[2]));
  const catalogueLines = data?.[1].features;
  const catalogueBounds = data?.[2].features;
  const catalogueLabels = data?.[3].features;
  stars = catalogueStars ?? brightStars;
  lines = catalogueLines ?? [];
  bounds = catalogueBounds ?? [];
  labels = catalogueLabels ?? [];
  fullCatalogue = Boolean(data);
  $('loadStars').textContent = fullCatalogue ? 'Unload full catalogue' : 'Load full catalogue online';
  $('catalogStatus').textContent = fullCatalogue
    ? `${stars.length} catalogue stars · ${labels.length} constellation labels · lines and boundaries`
    : 'Built-in bright stars · drag to explore';
  drawDome();
}

async function loadCatalogue(online) {
  let cached;
  try { cached = localStorage.getItem(catalogueKey); } catch {}
  if (cached) {
    try {
      showCatalogue(JSON.parse(cached));
      if (fullCatalogue) return;
    } catch {}
  }
  if (!online) return;
  $('catalogStatus').textContent = 'Downloading full catalogue…';
  try {
    const data = await Promise.all(datasets.map(async name => {
      const response = await fetch(catalogueUrl + name, {signal: AbortSignal.timeout(15000)});
      if (!response.ok) throw Error('Catalogue request failed');
      return response.json();
    }));
    showCatalogue(data);
    try { localStorage.setItem(catalogueKey, JSON.stringify(data)); } catch {}
  } catch {
    $('catalogStatus').textContent = 'Full catalogue unavailable. Showing built-in bright stars.';
  }
}

async function toggleCatalogue() {
  const button = $('loadStars');
  button.disabled = true;
  try {
    if (fullCatalogue) {
      let removed = true;
      try { localStorage.removeItem(catalogueKey); } catch { removed = false; }
      showCatalogue(null);
      if (!removed) $('catalogStatus').textContent = 'Showing built-in bright stars. Browser storage could not be cleared.';
    } else {
      await loadCatalogue(true);
    }
  } finally {
    button.disabled = false;
  }
}
let yaw=180,elev=30,follow=false;const cv=$('dome'),ctx=cv.getContext('2d');function horiz(ra,dec,t){const sid=norm(280.46061837+360.98564736629*(t.getTime()/86400000-10957.5)+LNG),H=sid-ra;return {azimuth:norm(atan(-cos(dec)*sin(H),sin(dec)*cos(LAT)-cos(dec)*cos(H)*sin(LAT))),altitude:Math.asin(Math.max(-1,Math.min(1,sin(dec)*sin(LAT)+cos(dec)*cos(H)*cos(LAT))))/R}}
function drawDome(){if($('explore').hidden)return;const w=cv.clientWidth,h=cv.clientHeight;if(!w||!h)return;const dpi=Math.min(devicePixelRatio||1,2);if(cv.width!==Math.round(w*dpi)||cv.height!==Math.round(h*dpi)){cv.width=Math.round(w*dpi);cv.height=Math.round(h*dpi)}ctx.setTransform(dpi,0,0,dpi,0,0);const t=exploreDate(),s=sky(t);if(follow&&heading!==null){yaw=norm(heading+offset+(headingType==='mag'?delta():0));elev=Math.max(-89,Math.min(89,pitch))}const f=w/2/Math.tan(Number($('zoom').value)*R/2);function project(a,b){const d=a-yaw,x=cos(b)*sin(d),y=sin(b)*cos(elev)-cos(b)*cos(d)*sin(elev),z=sin(b)*sin(elev)+cos(b)*cos(d)*cos(elev);return z>.05?[w/2+f*x/z,h/2-f*y/z]:null}const light=Math.max(0,Math.min(1,(s.sun.altitude+18)/30));ctx.fillStyle=`rgb(${Math.round(5+65*light)},${Math.round(9+105*light)},${Math.round(20+150*light)})`;ctx.fillRect(0,0,w,h);function path(coords,color){ctx.strokeStyle=color;ctx.beginPath();let prev=null;for(const c of coords){const q=horiz(c[0],c[1],t),v=project(q.azimuth,q.altitude);if(v&&prev&&Math.hypot(v[0]-prev[0],v[1]-prev[1])<w*.7){ctx.moveTo(...prev);ctx.lineTo(...v)}prev=v}ctx.stroke()}function geom(g,color){if(g.type==='LineString')path(g.coordinates,color);else if(g.type==='MultiLineString'||g.type==='Polygon')g.coordinates.forEach(c=>path(c,color));else if(g.type==='MultiPolygon')g.coordinates.flat().forEach(c=>path(c,color))}if($('clines').checked)lines.forEach(f=>geom(f.geometry,'#547299'));if($('cbounds').checked)bounds.forEach(f=>geom(f.geometry,'#657080'));ctx.font='11px system-ui';for(const [ra,dec,mag,name] of stars){const q=horiz(ra,dec,t);if(q.altitude<0||mag>6-5*light)continue;const v=project(q.azimuth,q.altitude);if(!v||v[0]<0||v[0]>w||v[1]<0||v[1]>h)continue;ctx.fillStyle=`rgba(235,243,255,${Math.max(.15,1-mag/8)*(1-light*.7)})`;ctx.beginPath();ctx.arc(...v,Math.max(.6,2.5-mag*.32),0,Math.PI*2);ctx.fill();if(name&&mag<1.5)ctx.fillText(name,v[0]+5,v[1]-4)}if($('cnames').checked){ctx.fillStyle='#a7b8cf';for(const l of labels){if(l.geometry.type!=='Point')continue;const q=horiz(...l.geometry.coordinates,t),v=project(q.azimuth,q.altitude);if(v&&q.altitude>=0)ctx.fillText(l.properties.name||l.id||'',...v)}}for(const k of Object.keys(names)){const q=s[k],v=project(q.azimuth,q.altitude);if(!v||q.altitude<0)continue;ctx.fillStyle=colors[k];ctx.beginPath();ctx.arc(...v,k==='sun'||k==='moon'?9:4,0,Math.PI*2);ctx.fill();ctx.fillText(names[k],v[0]+12,v[1])}ctx.strokeStyle='#8da4b8';ctx.beginPath();let prev=null;for(let a=0;a<=360;a+=2){let v=project(a,0);if(v&&prev&&Math.hypot(v[0]-prev[0],v[1]-prev[1])<w*.5){ctx.moveTo(...prev);ctx.lineTo(...v)}prev=v}ctx.stroke();ctx.fillStyle='#fff';ctx.fillText(`Az ${norm(yaw).toFixed(0)}° · Alt ${elev.toFixed(0)}°`,12,20)}
let pointers=new Map();cv.onpointerdown=e=>{cv.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY])};cv.onpointermove=e=>{if(!pointers.has(e.pointerId))return;const old=pointers.get(e.pointerId);if(pointers.size===2){const other=[...pointers].find(([k])=>k!==e.pointerId)[1],a=Math.hypot(old[0]-other[0],old[1]-other[1]),b=Math.hypot(e.clientX-other[0],e.clientY-other[1]);if(b>0)$('zoom').value=Math.max(25,Math.min(120,Number($('zoom').value)*a/b))}else{if(follow) setDomeFollow(false);yaw=norm(yaw-(e.clientX-old[0])*.25);elev=Math.max(-89,Math.min(89,elev+(e.clientY-old[1])*.25))}pointers.set(e.pointerId,[e.clientX,e.clientY]);drawDome()};cv.onpointerup=cv.onpointercancel=e=>pointers.delete(e.pointerId);cv.onwheel=e=>{e.preventDefault();$('zoom').value=Math.max(25,Math.min(120,Number($('zoom').value)+Math.sign(e.deltaY)*5));drawDome()};
