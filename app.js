// ===========================================================
// Room Type Signal — app logic
// Expects NEIGHBOURHOODS and BOROUGHS arrays from data.js,
// pulled directly from the trained pipeline's OneHotEncoder
// categories, so the dropdown values always match the model.
// ===========================================================

const BOROUGH_COLORS = {
  'Bronx': 'var(--bronx)',
  'Brooklyn': 'var(--brooklyn)',
  'Manhattan': 'var(--manhattan)',
  'Queens': 'var(--queens)',
  'Staten Island': 'var(--staten-island)',
};

// Approximate borough centroids, used to prefill lat/long when a borough is picked.
const BOROUGH_CENTROIDS = {
  'Bronx': [40.8448, -73.8648],
  'Brooklyn': [40.6782, -73.9442],
  'Manhattan': [40.7831, -73.9712],
  'Queens': [40.7282, -73.7949],
  'Staten Island': [40.5795, -74.1502],
};

const ROOM_TYPE_META = {
  'Entire home/apt': { color: 'var(--entire)', label: 'Entire home/apt' },
  'Private room': { color: 'var(--private)', label: 'Private room' },
  'Shared room': { color: 'var(--shared)', label: 'Shared room' },
};

let selectedBorough = null;

// ---------- Build borough chips ----------
function buildBoroughPicker() {
  const wrap = document.getElementById('borough-picker');
  BOROUGHS.forEach((borough) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'borough-chip';
    chip.style.setProperty('--chip-color', BOROUGH_COLORS[borough] || 'var(--text-faint)');
    chip.dataset.borough = borough;
    chip.innerHTML = `<span class="dot"></span><span>${borough}</span>`;
    chip.addEventListener('click', () => selectBorough(borough, chip));
    wrap.appendChild(chip);
  });
}

function selectBorough(borough, chipEl) {
  selectedBorough = borough;
  document.querySelectorAll('.borough-chip').forEach((c) => c.classList.remove('active'));
  chipEl.classList.add('active');

  const [lat, lng] = BOROUGH_CENTROIDS[borough];
  document.getElementById('latitude').value = lat;
  document.getElementById('longitude').value = lng;
}

// ---------- Build neighbourhood datalist ----------
function buildNeighbourhoodList() {
  const list = document.getElementById('neighbourhood-list');
  NEIGHBOURHOODS.slice().sort().forEach((n) => {
    const opt = document.createElement('option');
    opt.value = n;
    list.appendChild(opt);
  });
}

// ---------- Split-flap board rendering ----------
function renderFlapBoard(text) {
  const row = document.getElementById('flap-row');
  row.innerHTML = '';
  const chars = text.toUpperCase().split('');
  chars.forEach((ch, i) => {
    const flap = document.createElement('div');
    if (ch === ' ') {
      flap.className = 'flap space';
    } else {
      flap.className = 'flap';
      const span = document.createElement('span');
      span.className = 'flap-char';
      span.textContent = ch;
      flap.appendChild(span);
    }
    row.appendChild(flap);
  });
  return row;
}

async function animateFlapBoard(finalText) {
  const row = renderFlapBoard(finalText);
  const flaps = Array.from(row.querySelectorAll('.flap:not(.space)'));
  const cycles = 6;
  const glyphs = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ/';

  for (let step = 0; step < cycles; step++) {
    flaps.forEach((flap, idx) => {
      // stagger settle time per column so it reads left-to-right
      const settleAt = idx * 1 + 2;
      if (step < cycles - 1 && step < settleAt) {
        const span = flap.querySelector('.flap-char');
        span.textContent = glyphs[Math.floor(Math.random() * glyphs.length)];
        flap.classList.add('settling');
      }
    });
    await sleep(55);
  }
  // land on the real text
  const finalChars = finalText.toUpperCase().split('').filter((c) => c !== ' ');
  flaps.forEach((flap, idx) => {
    const span = flap.querySelector('.flap-char');
    span.textContent = finalChars[idx];
    flap.classList.add('settling');
  });
}

function sleep(ms) { return new Promise((res) => setTimeout(res, ms)); }

// ---------- Signal bars ----------
function renderSignalBars(probabilities, classes, predicted) {
  const wrap = document.getElementById('signal-bars');
  wrap.innerHTML = '';

  const rows = classes.map((cls, i) => ({ cls, pct: probabilities[i] }));
  rows.forEach(({ cls, pct }) => {
    const meta = ROOM_TYPE_META[cls] || { color: 'var(--text-faint)', label: cls };
    const row = document.createElement('div');
    row.className = 'signal-row' + (cls === predicted ? ' winner' : '');
    row.innerHTML = `
      <span class="signal-label">${meta.label}</span>
      <span class="signal-track"><span class="signal-fill" style="background:${meta.color}"></span></span>
      <span class="signal-pct">${(pct * 100).toFixed(1)}%</span>
    `;
    wrap.appendChild(row);
    requestAnimationFrame(() => {
      row.querySelector('.signal-fill').style.width = `${(pct * 100).toFixed(1)}%`;
    });
  });
}

// ---------- Board state toggles ----------
function showBoardState(state) {
  document.getElementById('board-idle').hidden = state !== 'idle';
  document.getElementById('board-result').hidden = state !== 'result';
  document.getElementById('board-error').hidden = state !== 'error';
}

// ---------- Form submit ----------
async function handlePredict(event) {
  event.preventDefault();

  const btn = document.getElementById('predict-btn');
  const form = event.target;

  if (!selectedBorough) {
    showBoardState('error');
    document.getElementById('board-error-copy').textContent = 'Pick a borough before requesting a prediction.';
    return;
  }

  const payload = {
    latitude: parseFloat(document.getElementById('latitude').value),
    longitude: parseFloat(document.getElementById('longitude').value),
    price: parseFloat(document.getElementById('price').value),
    minimum_nights: parseInt(document.getElementById('minimum_nights').value, 10),
    number_of_reviews: parseInt(document.getElementById('number_of_reviews').value, 10),
    reviews_per_month: parseFloat(document.getElementById('reviews_per_month').value),
    calculated_host_listings_count: parseInt(document.getElementById('calculated_host_listings_count').value, 10),
    availability_365: parseInt(document.getElementById('availability_365').value, 10),
    neighbourhood_group: selectedBorough,
    neighbourhood: document.getElementById('neighbourhood').value,
  };

  const apiUrl = document.getElementById('api-url').value.trim();

  btn.disabled = true;
  btn.querySelector('.predict-btn-label').textContent = 'Predicting…';

  try {
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Server responded ${res.status}: ${errBody.slice(0, 200)}`);
    }

    const data = await res.json();
    const predicted = data.Predicted_room_type;
    const probabilities = data.Probability;
    const classes = ['Entire home/apt', 'Private room', 'Shared room'];

    showBoardState('result');
    await animateFlapBoard(predicted);

    const boroughDot = document.getElementById('result-borough');
    boroughDot.innerHTML = `<span class="dot" style="background:${BOROUGH_COLORS[selectedBorough]}"></span><span>${selectedBorough} · ${payload.neighbourhood}</span>`;

    renderSignalBars(probabilities, classes, predicted);

  } catch (err) {
    showBoardState('error');
    document.getElementById('board-error-copy').textContent =
      err.message.includes('Failed to fetch')
        ? `Couldn't reach ${apiUrl}. Make sure the FastAPI server is running and CORS is enabled.`
        : err.message;
  } finally {
    btn.disabled = false;
    btn.querySelector('.predict-btn-label').textContent = 'Get prediction';
  }
}

// ---------- Init ----------
document.addEventListener('DOMContentLoaded', () => {
  buildBoroughPicker();
  buildNeighbourhoodList();
  document.getElementById('predict-form').addEventListener('submit', handlePredict);
});
