const $ = id => document.getElementById(id);
const names = {sun:'Sun', moon:'Moon', Mercury:'Mercury', Venus:'Venus', Mars:'Mars',
  Jupiter:'Jupiter', Saturn:'Saturn', Polaris:'Polaris'};
const colors = {sun:'#f8bd40', moon:'#b7d4ff', Mercury:'#aaa', Venus:'#f4dfb4',
  Mars:'#ef795f', Jupiter:'#d9a77c', Saturn:'#e5c88d', Polaris:'#a6d8ff'};
const compassPoints = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const directions = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
const phases = ['New', 'Waxing crescent', 'First quarter', 'Waxing gibbous',
  'Full', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
let LAT = 55.8642;
let LNG = -4.2518;
let heading = null;
let headingType = 'mag';
let pitch = 0;
let offset = 0;
let mapFollow = false;
let target = null;
let pathCache;
let stream = null;
let cameraRequest = 0;
let orientationStarted = false;
let orientationTimer;

const delta = () => Number($('decl').value) || 0;
const bearing = azimuth => norm(azimuth - ($('north').value === 'mag' ? delta() : 0));
const trueHeading = () => norm(heading + offset + (headingType === 'mag' ? delta() : 0));
const viewHeading = () => mapFollow && heading !== null ? bearing(trueHeading()) : 0;
const mapKeys = () => $('planets').checked ? Object.keys(names) : ['sun', 'moon'];

function point(azimuth, radius) {
  return [200 + radius * sin(azimuth), 200 - radius * cos(azimuth)];
}

function pos(object, key) {
  const radius = $('altmode').checked
    ? Math.max(0, Math.min(150, 150 * (1 - object.altitude / 90)))
    : key === 'moon' ? 112 : 140;
  return point(bearing(object.azimuth) - viewHeading(), radius);
}

function marker(key, position, positions, labelY = 27) {
  const [x, y] = pos(position, key);
  const color = colors[key];
  const opacity = position.altitude < 0 ? .35 : 1;
  let shape;
  if (key === 'sun') {
    shape = `<circle r="10" fill="${color}"/>`;
    for (let angle = 0; angle < 360; angle += 45) {
      shape += `<line x1="${14 * sin(angle)}" y1="${14 * cos(angle)}" x2="${19 * sin(angle)}"
        y2="${19 * cos(angle)}" stroke="${color}" stroke-width="2"/>`;
    }
  } else if (key === 'moon') {
    const fraction = positions.illumination;
    const waxing = positions.phase < 180;
    const width = Math.max(.001, 12 * Math.abs(2 * fraction - 1));
    const sun = pos(positions.sun, 'sun');
    const rotation = atan(sun[1] - y, sun[0] - x) - (waxing ? 0 : 180);
    shape = `<g transform="rotate(${rotation})"><circle r="12" fill="#26354a" stroke="${color}"/>
      <path d="M0 -12 A12 12 0 0 ${+waxing} 0 12 A${width} 12 0 0 ${+((fraction > .5) === waxing)} 0 -12"
        fill="${color}"/></g>`;
  } else shape = `<circle r="5" fill="${color}"/>`;
  return `<g transform="translate(${x} ${y})" opacity="${opacity}">${shape}
    <text y="${labelY}" text-anchor="middle" font-size="11" fill="currentColor">${names[key]}</text></g>`;
}

function skyPaths(time) {
  const start = Date.UTC(time.getUTCFullYear(), time.getUTCMonth(), time.getUTCDate());
  const key = [start, LAT, LNG].join();
  if (pathCache?.key !== key) {
    pathCache = {key, positions: Array.from({length: 289}, (_, step) => sky(new Date(start + step * 300000)))};
  }
  return ['sun', 'moon'].map(name => {
    const segments = [[], []];
    let previous;
    for (const sample of pathCache.positions) {
      const current = pos(sample[name], name);
      if (previous) segments[sample[name].altitude < 0 ? 1 : 0].push('M' + previous.join(',') + 'L' + current.join(','));
      previous = current;
    }
    const above = `<path d="${segments[0].join(' ')}" opacity=".6"/>`;
    const below = `<path d="${segments[1].join(' ')}" opacity=".22" stroke-dasharray="2 3"/>`;
    return `<g fill="none" stroke="${colors[name]}">${above}${below}</g>`;
  }).join('');
}

function renderMap(time, positions, selected) {
  let svg = '';
  if ($('altmode').checked) {
    for (const radius of [50, 100]) svg += '<circle cx="200" cy="200" r="' + radius + '" fill="none" stroke="currentColor" opacity=".16"/>';
  }
  svg += '<circle cx="200" cy="200" r="150" fill="none" stroke="currentColor" opacity=".42"/>';
  compassPoints.forEach((direction, index) => {
    const [x, y] = point(index * 45 - viewHeading(), 179);
    svg += '<text x="' + x + '" y="' + (y + 4) + '" text-anchor="middle" font-size="13" fill="currentColor">' + direction + '</text>';
  });
  if ($('paths').checked) svg += skyPaths(time);
  const [sunX, sunY] = pos(positions.sun, 'sun');
  const [moonX, moonY] = pos(positions.moon, 'moon');
  const sunLabelY = Math.hypot(sunX - moonX, sunY - moonY) < 35 ? -24 : 27;
  for (const key of mapKeys()) {
    const show = key === 'sun' || key === 'moon' || positions[key].altitude >= 0 || $('below').checked;
    if (show && key !== selected) svg += marker(key, positions[key], positions, key === 'sun' ? sunLabelY : 27);
  }
  if (selected) {
    const [x, y] = pos(positions[selected], selected);
    svg += '<circle cx="' + x + '" cy="' + y + '" r="22" fill="none" stroke="var(--accent)" stroke-width="1.6"/>';
    svg += marker(selected, positions[selected], positions, selected === 'sun' ? sunLabelY : 27);
  }
  $('sky').innerHTML = svg;
  $('orientation').textContent = mapFollow && heading !== null ? 'Following phone' :
    $('north').value === 'mag' ? 'Magnetic north up' : 'North up';
  $('sky').nextElementSibling.firstElementChild.textContent = $('altmode').checked
    ? 'Horizon ring · centre is straight up · dim objects are below the horizon'
    : 'Direction only · dim objects are below the horizon';
}

function renderNow() {
  const time = new Date();
  const positions = sky(time);
  const visible = mapKeys().filter(key => positions[key].altitude >= 0);
  const selected = visible.includes(target) ? target : visible.find(key => key !== 'sun') || visible[0];
  const cards = $('cards');
  if (cards.dataset.objects !== visible.join(',')) {
    cards.dataset.objects = visible.join(',');
    cards.replaceChildren();
    for (const key of visible) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.object = key;
      button.append(document.createElement('span'), document.createElement('small'));
      button.firstElementChild.textContent = names[key];
      button.addEventListener('click', () => { target = key; renderNow(); });
      cards.append(button);
    }
  }
  for (const button of cards.children) {
    const key = button.dataset.object;
    button.setAttribute('aria-pressed', key === selected);
    const direction = compassPoints[Math.round(bearing(positions[key].azimuth) / 45) % 8];
    button.lastElementChild.textContent = direction + ' · ' + Math.round(positions[key].altitude) + '° up';
  }
  const description = $('targetDirection');
  let message = '<p>No tracked objects are above the horizon right now.</p>';
  if (selected) {
    const object = positions[selected];
    const direction = directions[Math.round(bearing(object.azimuth) / 45) % 8];
    const altitude = Math.round(object.altitude);
    const reference = $('north').value === 'mag' ? ' magnetic' : ' true';
    const detail = selected === 'sun' ? 'Never look directly at the Sun.' :
      selected === 'moon' ? phases[Math.round(positions.phase / 45) % 8] + ' · ' + Math.round(positions.illumination * 100) + '% lit' : '';
    const instruction = altitude >= 88 ? 'Look nearly straight up' :
      'Look ' + direction + ' (' + Math.round(bearing(object.azimuth)) % 360 + '°' + reference + '), about ' + altitude + '° up';
    message = '<strong>' + names[selected] + '</strong><p>' + instruction + '.</p>' + (detail ? '<small>' + detail + '</small>' : '');
  }
  if (description.innerHTML !== message) description.innerHTML = message;
  renderMap(time, positions, selected);
}

function setFeedback(id, message) {
  const element = $(id);
  if (element.textContent !== message) element.textContent = message;
  element.hidden = !message;
}

function orient(event) {
  if (Number.isFinite(event.webkitCompassHeading) && event.webkitCompassHeading >= 0) {
    heading = event.webkitCompassHeading;
    headingType = 'mag';
  } else if (event.absolute && Number.isFinite(event.alpha)) {
    heading = norm(-event.alpha);
    headingType = 'true';
  } else return;
  pitch = (event.beta || 0) - 90;
  clearTimeout(orientationTimer);
  if (mapFollow) setFeedback('compassStatus', 'Hold your phone flat.');
  if (follow) setFeedback('domeStatus', 'Hold your phone upright.');
  if (stream) setFeedback('cameraStatus', '');
  queueOrientationRender();
}

let framePending = false;
function queueOrientationRender() {
  if (framePending) return;
  framePending = true;
  requestAnimationFrame(() => {
    framePending = false;
    if (mapFollow && !$('now').hidden) renderMap(new Date(), sky(new Date()), currentMapTarget());
    if (follow) drawDome();
    renderCamera();
  });
}

function currentMapTarget() {
  return $('cards').querySelector('[aria-pressed=true]')?.dataset.object;
}

async function requestOrientation() {
  if (orientationStarted) return;
  if (!window.DeviceOrientationEvent) throw Error('Phone orientation is unavailable.');
  if (DeviceOrientationEvent.requestPermission &&
      await DeviceOrientationEvent.requestPermission() !== 'granted') throw Error('Phone orientation permission was denied.');
  if (!(mapFollow || follow || stream)) return;
  window.addEventListener('deviceorientation', orient);
  window.addEventListener('deviceorientationabsolute', orient);
  orientationStarted = true;
  orientationTimer = setTimeout(() => {
    if (mapFollow) setFeedback('compassStatus', 'No compass signal. The map is still north up.');
    if (follow) setFeedback('domeStatus', 'No compass signal. Drag to explore.');
    if (stream) setFeedback('cameraStatus', 'Camera active. Sky labels need a compass signal.');
  }, 4000);
}

function releaseOrientation() {
  if (mapFollow || follow || stream) return;
  window.removeEventListener('deviceorientation', orient);
  window.removeEventListener('deviceorientationabsolute', orient);
  clearTimeout(orientationTimer);
  orientationStarted = false;
  heading = null;
}

function renderCamera() {
  if (!stream || heading === null) return;
  const positions = sky(exploreDate());
  $('overlay').innerHTML = Object.keys(names).map(key => {
    const position = positions[key];
    const azimuth = norm(position.azimuth - trueHeading() + 180) - 180;
    const altitude = position.altitude - pitch;
    if (position.altitude < 0 || Math.abs(azimuth) > 30 || Math.abs(altitude) > 23) return '';
    return '<text x="' + (200 + azimuth * 400 / 60) + '" y="' + (150 - altitude * 300 / 46) +
      '" fill="' + colors[key] + '" font-size="14">● ' + names[key] + '</text>';
  }).join('');
}

function stopCamera() {
  cameraRequest++;
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  $('video').srcObject = null;
  $('overlay').replaceChildren();
  $('camera').hidden = true;
  $('ar').disabled = false;
  $('ar').textContent = 'Start camera';
  setFeedback('cameraStatus', '');
  releaseOrientation();
}

async function startCamera() {
  const request = ++cameraRequest;
  $('ar').disabled = true;
  try {
    const media = await navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: 'environment'}}, audio: false});
    if (request !== cameraRequest) {
      media.getTracks().forEach(track => track.stop());
      return;
    }
    stream = media;
    $('video').srcObject = media;
    $('camera').hidden = false;
    $('ar').textContent = 'Stop camera';
    renderCamera();
    if (heading === null) setFeedback('cameraStatus', 'Waiting for a phone compass signal…');
    try {
      await requestOrientation();
    } catch (error) {
      if (request === cameraRequest) setFeedback('cameraStatus', error.message);
    }
  } catch (error) {
    if (request === cameraRequest) setFeedback('cameraStatus', 'Camera unavailable. ' + error.message);
  } finally {
    if (request === cameraRequest) $('ar').disabled = false;
  }
}
