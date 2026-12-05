function etherNumber(value, decimals, signed = false) {
    if (!Number.isFinite(value)) return '—';
    const magnitude = Math.abs(value).toFixed(decimals);
    const [whole, fraction] = magnitude.split('.');
    const sign = Number(magnitude) === 0 ? '' : value < 0 ? '−' : signed ? '+' : '';
    return sign + whole.replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f') + (fraction ? ',' + fraction : '');
}

function etherCell(className, value, role = 'cell') {
    const cell = document.createElement('span');
    cell.className = className;
    cell.setAttribute('role', role);
    const groups = value.split('\u202f');
    cell.append(groups.shift());
    for (const group of groups) {
        const gap = document.createElement('span');
        gap.className = 'num-gap';
        gap.textContent = '\u202f';
        cell.append(gap, group);
    }
    return cell;
}

function drawEtherGlass(frame, photo) {
    const unit = frame.querySelector('.ether-unit');
    const material = unit.querySelector('.ether-material');
    const lines = unit.querySelector('.ether-lines');
    const samples = unit.querySelectorAll('.ether-sample');
    // Keep the reference's 800 × 600 coordinate system for the lens and its 4px blur.
    const sharp = document.createElement('canvas');
    sharp.width = 800;
    sharp.height = 600;
    const source = sharp.getContext('2d');
    if (photo) {
        const scale = Math.max(sharp.width / photo.naturalWidth, sharp.height / photo.naturalHeight);
        const w = photo.naturalWidth * scale;
        const h = photo.naturalHeight * scale;
        source.drawImage(photo, (sharp.width - w) / 2, (sharp.height - h) / 2, w, h);
    } else {
        source.fillStyle = '#25262c';
        source.fillRect(0, 0, sharp.width, sharp.height);
    }
    const soft = sharp.cloneNode();
    const blurred = soft.getContext('2d');
    blurred.drawImage(sharp, 0, 0);
    blurred.filter = 'blur(4px)';
    blurred.drawImage(sharp, 0, 0);

    const thumbnail = document.createElement('canvas');
    thumbnail.width = 32;
    thumbnail.height = 16;
    function draw() {
        const bounds = frame.getBoundingClientRect();
        const box = unit.getBoundingClientRect();
        const text = lines.getBoundingClientRect();
        if (!bounds.width || !box.width) return;
        const toSource = sharp.width / bounds.width;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        material.width = Math.round(box.width * dpr);
        material.height = Math.round(box.height * dpr);
        const ctx = material.getContext('2d');
        ctx.scale(material.width / box.width, material.height / box.height);
        const radius = bounds.width * .0325;
        const rim = Math.min(radius * .72, 9);
        const rings = Math.ceil(rim);
        // Nested rounded crops bend the photo at the rim. Drawing from the very
        // same image as the backdrop also works for JPEGs served without CORS.
        for (let ring = 0; ring <= rings; ring++) {
            const t = ring / rings;
            const inset = t * rim;
            const bend = (1 - t) ** 2 * rim * 1.12;
            const w = box.width * .983 + 2 * bend;
            const h = box.height * .983 + 2 * bend;
            const crop = [
                (box.left - bounds.left + (box.width - w) / 2) * toSource,
                (box.top - bounds.top + (box.height - h) / 2) * toSource,
                w * toSource, h * toSource, 0, 0, box.width, box.height
            ];
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(inset, inset, box.width - 2 * inset, box.height - 2 * inset, radius - inset);
            ctx.clip();
            ctx.drawImage(sharp, ...crop);
            ctx.globalAlpha = .24 + .50 * t;
            ctx.drawImage(soft, ...crop);
            ctx.restore();
        }

        // Reduce the photo under the actual text to one swatch. Keep the pixels
        // in the compositor: a browser may draw an external photo but not read it.
        const thumb = thumbnail.getContext('2d');
        thumb.imageSmoothingQuality = 'high';
        thumb.drawImage(sharp, (text.left - bounds.left) * toSource, (text.top - bounds.top) * toSource,
            text.width * toSource, text.height * toSource, 0, 0, thumbnail.width, thumbnail.height);
        for (const sample of samples) {
            const ctx = sample.getContext('2d');
            ctx.imageSmoothingQuality = 'high';
            // Switch to the stronger glass tint above roughly 45% sRGB luma.
            // Quantize before inversion so the two skins agree at the threshold.
            const tone = 'grayscale(1) brightness(1.12) contrast(255)';
            ctx.filter = sample.closest('.ether-day') ? tone : tone + ' invert(1)';
            ctx.drawImage(thumbnail, 0, 0, 1, 1);
        }
    }
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(frame);
    observer.observe(unit);
}

async function renderEtherCard(quotes, photo, cacheTime, decimalPlaces) {
    const frame = document.importNode(document.querySelector('#ether-template').content.firstElementChild, true);
    const lines = frame.querySelector('.ether-lines');
    for (const quote of quotes) {
        if (!quote) continue;
        const price = Number.isFinite(quote.regularMarketPrice) ? quote.regularMarketPrice : quote.marketPrice;
        if (!Number.isFinite(price)) continue;
        const change = quote.regularMarketChange;
        const precision = decimalPlaces(change ?? 0);
        const delta = etherCell('delta', etherNumber(change, precision, true));
        if (Number.isFinite(change) && Number(change.toFixed(precision)) !== 0) {
            const favourable = quote.inverse ? change > 0 : change < 0;
            delta.classList.add(favourable ? 'positive' : 'negative');
            let percent = quote.regularMarketChangePercent;
            if (!Number.isFinite(percent)) {
                const previousClose = price - change;
                percent = previousClose > 0 ? (change / previousClose) * 100 : 0;
            }
            // A 5% daily move reaches the most saturated shade in either direction.
            const strength = Math.min(Math.abs(percent) / 5, 1);
            delta.style.setProperty('--change-strength', (strength * 100) + '%');
        }
        const row = document.createElement('div');
        row.className = 'row';
        row.setAttribute('role', 'row');
        row.append(etherCell('ticker', quote.ticker.toUpperCase(), 'rowheader'),
            etherCell('price', etherNumber(price, decimalPlaces(price))), delta);
        lines.append(row);
    }
    if (!lines.childElementCount) throw new Error('No requested quotes available');

    // Both glass tints share one grid layout. Only the original table is exposed
    // to assistive technology and to the bot's .container .row .price check.
    const day = frame.querySelector('.ether-skin').cloneNode(true);
    day.classList.add('ether-day');
    day.setAttribute('aria-hidden', 'true');
    day.querySelector('.container').classList.remove('container');
    frame.querySelector('.ether-unit').append(day);
    if (photo) {
        photo.className = 'ether-photo';
        photo.alt = '';
        frame.prepend(photo);
    }
    if (cacheTime) {
        const stamp = document.createElement('time');
        stamp.className = 'ether-cache';
        stamp.textContent = cacheTime;
        frame.append(stamp);
    }
    document.querySelector('.card').replaceWith(frame);
    await Promise.all([500, 600].map(weight =>
        document.fonts.load(weight + ' 20px "IBM Plex Sans Condensed"', 'YDEX 1234567890,−+')));
    drawEtherGlass(frame, photo);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}
