// The live printer owns the window and its order. This view only plays the
// incoming lines, even if a refresh delivers several of them together.
const segmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter(undefined, {granularity:'grapheme'}) : null

function typeLine(line, appendResult) {
  // Reserve the full width (including the future text) so dates stay centred
  // and long player names never jump between lines while being typed.
  const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
  const parts = []
  let length = 0
  for (let node; (node = walker.nextNode());) {
    if (!node.data.trim() || (appendResult && node.parentElement.closest('.key'))) continue
    const text = node.data
    const letters = segmenter ? Array.from(segmenter.segment(text), s=>s.segment) : Array.from(text)
    parts.push({node, text, letters, start:length})
    length += letters.length
  }
  for (const part of parts) {
    const wrap = document.createElement('i')
    wrap.className = 'typeRun'
    part.rest = document.createElement('i')
    part.rest.textContent = part.text
    part.node.replaceWith(wrap)
    part.node.data = ''
    wrap.append(part.node, part.rest)
    part.chip = wrap.closest('.event b')
    part.chip?.classList.add('unprinted')
  }
  function write(count) {
    for (const {node, text, rest, letters, start, chip} of parts) {
      const n = Math.max(0, Math.min(count-start, letters.length))
      if (count >= length) {
        node.data = text
        rest.parentNode.replaceWith(node)
        chip?.classList.remove('unprinted')
        continue
      }
      const prefix = letters.slice(0,n).join('')
      if (node.data !== prefix) {
        node.data = prefix
        rest.textContent = text.slice(prefix.length)
        chip?.classList.remove('unprinted')
      }
      rest.parentNode.classList.toggle('typing', count >= start && n < letters.length)
    }
  }
  return {length, write}
}

export function createVidePrinter(roll, render, fit, preference) {
  let paused = false, onHome = false, frame = 0, lastTime
  let active, latest, previous = []
  const queue = []
  const idle = () => paused || !onHome || document.hidden

  function prepare() {
    render(latest)
    latest = null
    const lines = [...roll.querySelectorAll('.matchHead,.lineup')]
    const labels = lines.map(line=>line.textContent)
    if (!preference.matches) {
      // Match the retained suffix of the last window, including repeated
      // scores. A podium can extend a heading that has already been typed.
      let from = 0, best = 0, extend = false
      for (let i = 0; i < lines.length && previous.length; i++) {
        const append = lines[i].classList.contains('podium') &&
          lines[i].querySelector('.key').textContent === previous.at(-1)
        if (!append && labels[i] !== previous.at(-1)) continue
        let n = 1
        while (n <= i && n < previous.length && labels[i-n] === previous.at(-1-n)) n++
        if (n > best) {
          best = n
          from = append ? i : i+1
          extend = append
        }
      }
      for (const line of lines.slice(from)) {
        const append = extend && line === lines[from]
        const slot = line.matches('.matchHead,.bulletin > .lineup,.entry > .lineup:not(.event)')
          ? line.parentElement : line
        if (!append) slot.classList.add('waiting')
        queue.push({line, slot, append})
      }
    }
    previous = labels
    fit()
  }

  function tick(now) {
    frame = 0
    if (idle()) return
    if (!active) {
      if (!queue.length && latest) prepare()
      if (!queue.length) return
      const {line, slot, append} = queue.shift()
      slot.classList.remove('waiting')
      const text = typeLine(line, append)
      fit()
      const lift = append ? 0 : line.getBoundingClientRect().height
      const delay = lift ? 205 : 0
      const duration = Math.min(1200, Math.max(230, text.length * 25))
      active = {text, lift, delay, duration, elapsed:0, count:-1}
      lastTime = now
    }
    const a = active
    a.elapsed += now - (lastTime ?? now)
    lastTime = now
    const travel = a.delay ? Math.max(0,1-a.elapsed/a.delay) : 0
    roll.style.transform = travel ? 'translateY('+a.lift*travel**3+'px)' : ''
    const count = Math.min(a.text.length, Math.floor((a.elapsed - a.delay*.65) / a.duration * a.text.length))
    if (count > a.count) {
      a.text.write(count)
      a.count = count
    }
    if (a.elapsed >= a.delay + a.duration + 110) active = null
    if (active || queue.length || latest) frame = requestAnimationFrame(tick)
  }

  function sync() {
    if (idle() || preference.matches) {
      cancelAnimationFrame(frame)
      frame = 0
      lastTime = undefined
    }
    if (preference.matches) {
      if (active && active.count < active.text.length) active.text.write(Infinity)
      active = null
      roll.style.transform = ''
      for (const {slot} of queue.splice(0)) slot.classList.remove('waiting')
      if (latest && !paused) prepare()
      else fit()
    } else if (!idle() && !frame && (latest || active || queue.length)) {
      frame = requestAnimationFrame(tick)
    }
  }

  document.addEventListener('visibilitychange',sync)
  preference.addEventListener('change',sync)
  return {
    show(visible) { onHome = visible; sync() },
    pause(value) { paused = value; sync() },
    update(groups) { latest = groups; sync() }
  }
}
