let view = 'now';
let timeZone = 'Europe/London';
let planBase = null;
let playing = false;
let nightCache;
let forecast;
let forecastState = 'idle';
let forecastController;
let locationRequest = 0;
let dateFormat;
let timeFormat;
let partsFormat;

function setTimeZone(zone) {
  timeZone = zone;
  dateFormat = new Intl.DateTimeFormat(undefined, {timeZone, weekday: 'short', month: 'short', day: 'numeric'});
  timeFormat = new Intl.DateTimeFormat(undefined, {timeZone, hour: 'numeric', minute: '2-digit', timeZoneName: 'short'});
  partsFormat = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  });
}

function localParts(time) {
  return Object.fromEntries(partsFormat.formatToParts(time).map(part => [part.type, part.value]));
}

function wallClock(time) {
  const {year, month, day, hour, minute} = localParts(time);
  return year + '-' + month + '-' + day + 'T' + hour + ':' + minute;
}

function localInstant(value) {
  const wall = Date.parse(value + 'Z');
  if (!Number.isFinite(wall)) return null;
  // Try offsets on either side of a daylight-saving transition. Use the first
  // occurrence of a repeated time and reject times skipped by the clock change.
  for (const shift of [-86400000, 0, 86400000]) {
    const sample = wall + shift;
    const offset = Date.parse(wallClock(sample) + 'Z') - sample;
    const candidate = wall - offset;
    if (wallClock(candidate) === value) return candidate;
  }
  return null;
}

const planTime = () => planBase === null ? null : planBase + Number($('slider').value) * 60000;
const exploreDate = () => new Date($('plannedSky').checked ? planTime() ?? Date.now() : Date.now());
// Magnetic settings follow the live observing date.
const date = () => new Date();

const eventDefinitions = [
  ['Sunrise', 'sun', -.833, 1], ['Sunset', 'sun', -.833, -1],
  ['Moonrise', 'moon', 0, 1], ['Moonset', 'moon', 0, -1],
  ['Morning golden hour begins', 'sun', -4, 1], ['Morning golden hour ends', 'sun', 6, 1],
  ['Evening golden hour begins', 'sun', 6, -1], ['Evening golden hour ends', 'sun', -4, -1],
  ['Morning blue hour begins', 'sun', -6, 1], ['Morning blue hour ends', 'sun', -4, 1],
  ['Evening blue hour begins', 'sun', -4, -1], ['Evening blue hour ends', 'sun', -6, -1],
  ['Astronomical darkness begins', 'sun', -18, -1], ['Astronomical dawn', 'sun', -18, 1]
];

function crossing(samples, object, altitude, direction) {
  for (let index = 1; index < samples.length; index++) {
    const before = samples[index - 1];
    const after = samples[index];
    const a = before.sky[object].altitude - altitude;
    const b = after.sky[object].altitude - altitude;
    if (a * direction < 0 && b * direction >= 0) {
      return before.time + (after.time - before.time) * -a / (b - a);
    }
  }
  return null;
}

function adjacentDate(day, days) {
  return new Date(Date.parse(day + 'T12:00Z') + days * 86400000).toISOString().slice(0, 10);
}

function observingNight(day) {
  const key = [day, LAT, LNG, timeZone].join();
  if (nightCache?.key === key) return nightCache;
  const start = localInstant(day + 'T12:00');
  const end = localInstant(adjacentDate(day, 1) + 'T12:00');
  const samples = [];
  for (let time = start; time <= end; time += 300000) {
    samples.push({time, sky: sky(new Date(time))});
  }
  const events = eventDefinitions.map(([label, object, altitude, direction]) =>
    [label, crossing(samples, object, altitude, direction)]);
  const noon = samples.filter(sample => sample.time < start + 5 * 3600000)
    .reduce((highest, sample) => sample.sky.sun.altitude > highest.sky.sun.altitude ? sample : highest);
  events.push(['Solar noon (approx.)', noon.time]);
  events.sort((a, b) => (a[1] ?? Infinity) - (b[1] ?? Infinity));
  const darkest = samples.reduce((lowest, sample) => sample.sky.sun.altitude < lowest.sky.sun.altitude ? sample : lowest);
  const firstDark = samples[0].sky.sun.altitude <= -18;
  const lastDark = samples.at(-1).sky.sun.altitude <= -18;
  const dusk = crossing(samples, 'sun', -18, -1);
  const dawn = crossing(samples, 'sun', -18, 1);
  const eveningEnd = dusk !== null && dawn !== null && dawn > dusk ? dawn : end;
  const sampleTime = dusk !== null ? Math.min(dusk + 1800000, (dusk + eveningEnd) / 2) : darkest.time;
  nightCache = {key, start, end, events, firstDark, lastDark, dusk, dawn, sampleTime};
  return nightCache;
}

function updateForecastDisplay(time, positions) {
  const measuredAt = timeFormat.format(time);
  const index = forecast?.time.indexOf(Math.floor(time / 3600000) * 3600) ?? -1;
  const cloud = forecast?.cloud_cover[index];
  $('cloudValue').textContent = Number.isFinite(cloud) ? Math.round(cloud) + '% cloud cover' : '—';
  const forecastMessage = {
    loading: 'Loading forecast…',
    error: 'Forecast unavailable. Refresh to try again.',
    idle: 'Forecast from Open-Meteo',
    ready: Number.isFinite(cloud) ? 'Near ' + measuredAt + ' · Open-Meteo' : 'No forecast for this time.'
  }[forecastState];
  if ($('weatherout').textContent !== forecastMessage) $('weatherout').textContent = forecastMessage;

  const darkness = Math.max(0, Math.min(1, -positions.sun.altitude / 18));
  const moon = 1 - positions.illumination * Math.max(0, sin(positions.moon.altitude));
  const humidity = forecast?.relative_humidity_2m[index];
  const visibility = forecast?.visibility[index];
  const wind = forecast?.wind_speed_10m[index];
  let score = null;
  let detail = 'Darkness ' + Math.round(darkness * 100) + '% · moonlight suitability ' + Math.round(moon * 100) + '%';
  if ([cloud, humidity, visibility, wind].every(Number.isFinite)) {
    const atmosphere = .45 * Math.min(1, visibility / 20000) + .35 * (1 - humidity / 100) + .2 * Math.max(0, 1 - wind / 50);
    score = Math.round(100 * darkness * (.55 * (1 - cloud / 100) + .25 * moon + .2 * atmosphere));
    detail += ' · humidity ' + humidity + '% · visibility ' + (visibility / 1000).toFixed(1) + ' km · wind ' + wind + ' km/h. Heuristic estimate.';
  } else detail += ' · weather data unavailable for this time.';
  $('quality').textContent = score === null ? '—' : score + ' / 100';
  $('qualitybar').value = score ?? 0;
  $('qualitydetail').textContent = detail;
}

async function loadForecast() {
  forecastController?.abort();
  const controller = new AbortController();
  forecastController = controller;
  forecastState = 'loading';
  renderTonight();
  try {
    const params = new URLSearchParams({
      latitude: LAT, longitude: LNG,
      hourly: 'cloud_cover,relative_humidity_2m,visibility,wind_speed_10m',
      timeformat: 'unixtime', forecast_days: 7
    });
    const response = await fetch('https://api.open-meteo.com/v1/forecast?' + params, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])
    });
    if (!response.ok) throw Error('Forecast request failed');
    const data = await response.json();
    if (!Array.isArray(data.hourly?.time)) throw Error('Forecast response was incomplete');
    if (controller.signal.aborted) return;
    forecast = data.hourly;
    forecastState = 'ready';
  } catch {
    if (controller.signal.aborted) return;
    forecast = undefined;
    forecastState = 'error';
  }
  if (view === 'tonight') renderTonight();
}

function renderTonight() {
  if (view !== 'tonight') return;
  const planned = planTime();
  const day = wallClock(planned ?? Date.now()).slice(0, 10);
  const night = observingNight(day);
  const time = planned ?? night.sampleTime;
  const positions = sky(new Date(time));
  $('tonightTitle').textContent = planned === null ? 'Tonight' : 'Planned night';
  $('nightDate').textContent = dateFormat.format(night.start) + ' – ' + dateFormat.format(night.end);
  if (night.dusk !== null) {
    $('darkTime').textContent = 'Starts ' + timeFormat.format(night.dusk);
    $('darkDetail').textContent = night.dawn !== null && night.dawn > night.dusk
      ? 'Until ' + timeFormat.format(night.dawn)
      : 'Sun reaches 18° below the horizon.';
  } else if (night.firstDark || night.lastDark) {
    $('darkTime').textContent = night.firstDark && night.lastDark && night.dawn === null ? 'Dark throughout' : 'Already dark at noon';
    $('darkDetail').textContent = night.dawn === null ? 'Sun stays at least 18° below the horizon.' : 'Until ' + timeFormat.format(night.dawn);
  } else {
    $('darkTime').textContent = 'No full darkness';
    $('darkDetail').textContent = 'Sun stays less than 18° below the horizon.';
  }
  const localTime = timeFormat.format(time);
  $('nightObjectsTitle').textContent = 'Above the horizon at ' + localTime;
  const objects = Object.keys(names).filter(key => key !== 'sun' && positions[key].altitude >= 0);
  $('nightObjects').textContent = objects.map(key => names[key]).join(' · ') ||
    'No tracked Moon, planets or Polaris above the horizon at this time.';
  if ($('events').dataset.night !== night.key) {
    $('events').dataset.night = night.key;
    $('events').innerHTML = night.events.map(([label, eventTime]) => '<div class="tile"><h3>' + label + '</h3><p>' +
      (eventTime === null ? 'No event this period' : dateFormat.format(eventTime) + ' · ' + timeFormat.format(eventTime)) + '</p></div>').join('');
  }
  $('offsetLabel').value = $('slider').value + ' min';
  $('planClock').textContent = planned === null ? 'Using tonight’s observing time in ' + timeZone :
    dateFormat.format(planned) + ' · ' + timeFormat.format(planned) + ' · ' + timeZone;
  updateForecastDisplay(time, positions);
}

function renderFrame() {
  const now = new Date();
  const theme = $('theme').value;
  document.body.className = theme === 'auto' ? (sky(now).sun.altitude >= 0 ? 'day' : '') : theme;
  const clockTime = view === 'explore' ? exploreDate() : now;
  $('clock').dateTime = clockTime.toISOString();
  $('clock').textContent = dateFormat.format(clockTime) + ' · ' + timeFormat.format(clockTime);
  autoMag();
  if (view === 'now') renderNow();
  if (view === 'tonight') renderTonight();
  if (view === 'explore') {
    drawDome();
    renderCamera();
  }
}

function setMapFollow(enabled) {
  mapFollow = enabled;
  $('sensor').textContent = enabled ? 'Stop following phone' : 'Follow my phone';
  $('sensor').setAttribute('aria-pressed', enabled);
  setFeedback('compassStatus', enabled ? (heading === null ? 'Waiting for a phone compass signal…' : 'Hold your phone flat.') : '');
  if (!enabled) releaseOrientation();
  if (view === 'now') renderNow();
}

function setDomeFollow(enabled) {
  follow = enabled;
  $('follow').textContent = enabled ? 'Stop following phone' : 'Follow my phone';
  $('follow').setAttribute('aria-pressed', enabled);
  setFeedback('domeStatus', enabled ? (heading === null ? 'Waiting for a phone compass signal…' : 'Hold your phone upright.') : '');
  if (!enabled) releaseOrientation();
}

async function toggleFollow(mode) {
  const isMap = mode === 'now';
  const setFollow = isMap ? setMapFollow : setDomeFollow;
  const enabled = isMap ? mapFollow : follow;
  setFollow(!enabled);
  if (enabled) return;
  try {
    await requestOrientation();
  } catch (error) {
    if (view !== mode || !(isMap ? mapFollow : follow)) return;
    setFollow(false);
    setFeedback(isMap ? 'compassStatus' : 'domeStatus', error.message);
  }
}

function switchView(nextView) {
  if (view === nextView) return;
  if (view === 'now') setMapFollow(false);
  if (view === 'explore') {
    setDomeFollow(false);
    stopCamera();
  }
  view = nextView;
  if (view === 'now' || (view === 'explore' && !$('plannedSky').checked)) setPlaying(false);
  for (const button of document.querySelectorAll('[data-view]')) {
    const selected = button.dataset.view === view;
    if (selected) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
    $(button.dataset.view).hidden = !selected;
  }
  $('plannedSkyOption').hidden = planBase === null;
  renderFrame();
  if (view === 'tonight' && forecastState === 'idle') loadForecast();
}

function setLocation(latitude, longitude, source) {
  locationRequest++;
  LAT = latitude;
  LNG = longitude;
  setTimeZone(tzlookup(LAT, LNG));
  $('lat').value = LAT;
  $('lon').value = LNG;
  $('locationLabel').textContent = source === 'example' ? 'Glasgow' :
    source === 'gps' ? 'Current location' : LAT.toFixed(2) + '°, ' + LNG.toFixed(2) + '°';
  $('locationSource').textContent = source === 'example' ? 'Example location' : timeZone.replaceAll('_', ' ');
  if (planBase !== null) $('date').value = wallClock(planBase);
  $('locationDialog').close();
  forecastController?.abort();
  forecast = undefined;
  forecastState = 'idle';
  renderFrame();
  if (view === 'tonight') loadForecast();
}

function setPlaying(enabled) {
  playing = enabled;
  $('play').textContent = enabled ? 'Pause time' : 'Play time';
}

function resetPlan() {
  planBase = null;
  $('date').value = '';
  $('slider').value = 0;
  $('plannedSky').checked = false;
  setPlaying(false);
  setFeedback('dateStatus', '');
  renderFrame();
}

setTimeZone(timeZone);
for (const button of document.querySelectorAll('[data-view]')) button.onclick = () => switchView(button.dataset.view);
$('settings').onclick = () => $('settingsDialog').showModal();
$('location').onclick = () => {
  $('lat').value = LAT;
  $('lon').value = LNG;
  setFeedback('locationStatus', '');
  $('locationDialog').showModal();
};
$('locationDialog').addEventListener('close', () => { locationRequest++; });
$('locationForm').onsubmit = event => {
  event.preventDefault();
  setLocation($('lat').valueAsNumber, $('lon').valueAsNumber, 'manual');
};
$('example').onclick = () => setLocation(55.8642, -4.2518, 'example');
$('gps').onclick = () => {
  const request = ++locationRequest;
  if (!navigator.geolocation) {
    setFeedback('locationStatus', 'Location is unavailable. Enter coordinates below.');
    return;
  }
  setFeedback('locationStatus', 'Finding your location…');
  navigator.geolocation.getCurrentPosition(position => {
    if (request === locationRequest && $('locationDialog').open) {
      setLocation(position.coords.latitude, position.coords.longitude, 'gps');
    }
  }, () => {
    if (request === locationRequest) setFeedback('locationStatus', 'Could not get your location. Enter coordinates below.');
  }, {timeout: 10000});
};

$('live').onclick = resetPlan;
$('date').onchange = () => {
  if (!$('date').value) { resetPlan(); return; }
  const localTime = localInstant($('date').value);
  if (localTime === null) {
    setFeedback('dateStatus', 'That local time does not exist. Choose another time.');
    return;
  }
  planBase = localTime;
  $('slider').value = 0;
  setPlaying(false);
  setFeedback('dateStatus', '');
  renderFrame();
};
$('slider').oninput = () => {
  planBase ??= observingNight(wallClock(Date.now()).slice(0, 10)).sampleTime;
  $('date').value = wallClock(planBase);
  setFeedback('dateStatus', '');
  renderFrame();
};
$('play').onclick = () => {
  planBase ??= observingNight(wallClock(Date.now()).slice(0, 10)).sampleTime;
  $('date').value = wallClock(planBase);
  setPlaying(!playing);
  renderFrame();
};
$('plannedSky').onchange = () => {
  if (!$('plannedSky').checked) setPlaying(false);
  renderFrame();
};

$('sensor').onclick = () => toggleFollow('now');
$('follow').onclick = () => toggleFollow('explore');
$('ar').onclick = () => stream ? stopCamera() : startCamera();
document.querySelector('.camera-panel').addEventListener('toggle', event => {
  if (!event.currentTarget.open) stopCamera();
});
$('weather').onclick = loadForecast;
$('loadStars').onclick = toggleCatalogue;
$('mag').onclick = () => { magneticEstimate(); renderFrame(); };
$('cal').onclick = () => {
  const result = prompt('Move your phone in a figure eight away from metal. Enter an optional heading correction in degrees.', offset);
  if (result !== null && Number.isFinite(Number(result))) offset = Number(result);
  renderFrame();
};
$('full').onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else await document.documentElement.requestFullscreen?.().catch(() => {});
};
for (const id of ['north', 'decl', 'paths', 'planets', 'altmode', 'below', 'theme', 'clines', 'cbounds', 'cnames']) {
  $(id).onchange = renderFrame;
}
$('zoom').oninput = drawDome;

renderFrame();
loadCatalogue(false);
setInterval(() => {
  if (playing) {
    planBase += Number($('speed').value) * 1000;
    $('date').value = wallClock(planBase);
  }
  renderFrame();
}, 1000);
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
