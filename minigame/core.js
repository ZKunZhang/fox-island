function createGame(c, makeLayer, storage, audio, height = 704) {
  // All devices share the same 14 rows. Keep collisions and input in board coordinates.
  const firstRow = -2,
    boardTop = 84 + 44 * firstRow,
    boardHeight = 612 - boardTop
  let boardScale = (height - 132) / boardHeight,
    margin = (height - 704) / 2
  const boardY = (y) => boardTop + (y - 60) / boardScale
  const muteKey = 'fox-island.muted'
  let muted = false,
    lastImpact = -Infinity,
    lastKill = -Infinity
  try {
    muted = storage.read(muteKey) === '1'
  } catch {}
  function sound(name) {
    if (muted || !audio) return
    if (name === 'hit' || name === 'kill') {
      // A finishing blow can preempt a regular hit in the same frame.
      if (name === 'kill') {
        if (ui - lastKill < 0.13) return
        lastKill = ui
      } else if (ui - lastImpact < 0.16) return
      lastImpact = ui
    }
    audio.play(name)
  }
  function toggleAudio() {
    muted = !muted
    if (muted) audio?.stop()
    else sound('tap')
    try {
      storage.write(muteKey, muted ? '1' : '0')
    } catch {}
  }

  let ui = 0,
    press = null,
    damageUntil = 0,
    landscape
  function grad(y, h, top, bottom) {
    const fill = c.createLinearGradient(0, y, 0, y + h)
    fill.addColorStop(0, top)
    fill.addColorStop(1, bottom)
    return fill
  }
  function ripple(x, y, color) {
    particles.push({ kind: 'ring', x, y, color, start: ui, life: 0.36 })
  }
  function float(text, x, y, color) {
    particles.push({
      kind: 'text',
      x: Math.min(342, Math.max(54, x)),
      y: Math.max(boardTop + 60, y),
      text,
      color,
      start: ui,
      life: 0.74,
    })
  }
  let modal = null,
    prev = 0
  const ink = '#392d32',
    white = '#fff9e2',
    tau = Math.PI * 2,
    X = (i) => 22 + i * 44,
    Y = (j) => 106 + j * 44
  let state,
    clock,
    wave,
    spawned,
    timer,
    hp,
    kills,
    pets,
    foes,
    eggs,
    drag,
    particles,
    trait,
    msg,
    until
  const levels = [
    {
      name: '青草湾',
      difficulty: '入门',
      path: [
        [1, 0],
        [1, 5],
        [7, 5],
      ],
      life: [2, 4, 7],
      speed: 30,
      tint: '#ffffff00',
      start: [
        [2, 4],
        [5, 6],
        [3, 8],
      ],
    },
    {
      name: '薄荷林',
      difficulty: '简单',
      path: [
        [6, 0],
        [6, 3],
        [2, 3],
        [2, 9],
        [5, 9],
      ],
      life: [3, 6, 11],
      speed: 34,
      tint: '#1be2bc38',
      start: [
        [5, 2],
        [3, 5],
        [5, 8],
      ],
    },
    {
      name: '琥珀坡',
      difficulty: '普通',
      path: [
        [2, 0],
        [2, 2],
        [6, 2],
        [6, 5],
        [1, 5],
        [1, 9],
      ],
      life: [3, 7, 13, 20],
      speed: 37,
      tint: '#ffae3670',
      start: [
        [3, 1],
        [5, 4],
        [3, 8],
      ],
    },
    {
      name: '霜雪谷',
      difficulty: '进阶',
      path: [
        [7, 0],
        [7, 4],
        [3, 4],
        [3, 8],
        [6, 8],
        [6, 11],
      ],
      life: [4, 9, 16, 25],
      speed: 41,
      tint: '#b7e8ff99',
      start: [
        [6, 3],
        [4, 5],
        [5, 9],
      ],
    },
    {
      name: '霞光岭',
      difficulty: '困难',
      path: [
        [4, 0],
        [4, 3],
        [1, 3],
        [1, 8],
        [5, 8],
        [5, 5],
        [7, 5],
      ],
      life: [4, 10, 18, 28, 40],
      speed: 44,
      tint: '#ff908381',
      start: [
        [3, 2],
        [2, 6],
        [4, 9],
      ],
    },
    {
      name: '暮色堡',
      difficulty: '挑战',
      path: [
        [1, 0],
        [1, 2],
        [6, 2],
        [6, 5],
        [3, 5],
        [3, 10],
      ],
      life: [5, 12, 22, 36, 54],
      speed: 49,
      tint: '#9897ef88',
      start: [
        [2, 1],
        [5, 4],
        [4, 8],
      ],
    },
  ].map((level) => ({ ...level, waves: level.life.length }))
  const saveKey = 'fox-island.stars.v1'
  let stars = levels.map(() => 0),
    unlocked = 0,
    current = 0,
    index = 0,
    level,
    route,
    length,
    blocked
  function refreshProgress() {
    const next = stars.indexOf(0)
    current = unlocked = next < 0 ? levels.length - 1 : next
  }
  try {
    const raw = storage.read(saveKey)
    if (raw) {
      const data = JSON.parse(raw)
      if (Array.isArray(data)) {
        for (let i = 0; i < levels.length; i++) {
          if (!Number.isInteger(data[i]) || data[i] < 1 || data[i] > 3) break
          stars[i] = data[i]
        }
      }
    }
  } catch {}
  refreshProgress()
  const guideKey = 'fox-island.guide.v1'
  const types = {
    fox: { name: '小狐', skill: '快剑 · 转速更快', speed: 6.2 },
    panda: { name: '熊猫', skill: '重击 · 每三击双倍伤害', speed: 5 },
    penguin: { name: '企鹅', skill: '冰霜 · 敌人减速 30%', speed: 5.4 },
  }
  const roster = ['fox', 'penguin', 'panda']
  let guideDone = stars[0] > 0,
    guide = 0,
    spawnIndex = 0
  try {
    guideDone = guideDone || storage.read(guideKey) === '1'
  } catch {}
  function finishGuide() {
    guide = 0
    guideDone = true
    try {
      storage.write(guideKey, '1')
    } catch {}
  }
  function navigate(page) {
    guide = 0
    state = page
    modal = drag = press = null
    particles = []
    until = 0
  }
  function openLevel(k, replay = false) {
    if (k > unlocked) return note('先通关第 ' + (unlocked + 1) + ' 关')
    guide = k === 0 && (replay || !guideDone) ? 1 : 0
    index = k
    level = levels[k]
    landscape = null
    route = []
    blocked = new Set()
    length = 0
    let x = X(level.path[0][0]),
      y = boardTop
    for (const [i, j] of level.path) {
      const dx = X(i) - x,
        dy = Y(j) - y,
        size = Math.hypot(dx, dy)
      route.push({ x, y, start: length, size, u: dx / size, v: dy / size })
      for (let d = 0; d <= size; d += 22)
        blocked.add(
          Math.floor((x + (dx * d) / size) / 44) +
            9 * Math.floor((y + (dy * d) / size - 84) / 44),
        )
      length += size
      x = X(i)
      y = Y(j)
    }
    reset()
  }
  function point(d) {
    const s =
      route.find((seg) => d <= seg.start + seg.size) || route[route.length - 1]
    return [s.x + (d - s.start) * s.u, s.y + (d - s.start) * s.v]
  }
  function count() {
    return 6 + wave * 2 + index
  }
  function pace() {
    return level.speed + wave * 3
  }
  function monster(d) {
    let life = level.life[wave - 1] + (spawned % 4 === 3 ? wave : 0)
    foes.push({ d, life, flash: 0, frost: 0 })
    spawned++
  }
  function pet(i, j, kind) {
    return { i, j, kind, l: 1, a: 0, hits: 0 }
  }
  function reset() {
    state = 'ready'
    clock = timer = kills = spawned = 0
    wave = 1
    hp = 6
    trait = msg = ''
    until = 0
    drag = null
    press = null
    damageUntil = 0
    particles = []
    if (guide) guide = 1
    spawnIndex = 2
    pets = level.start.map(([i, j], k) => pet(i, j, roster[k]))
    foes = []
    for (let d of [154, 112, 70, 28]) monster(d)
    eggs = [3, 5, 7, 10, 14, 18].map((life, k) => ({
      life,
      j: k + 6,
      flash: 0,
    }))
    modal = null
  }
  function dialog(title, body, choices) {
    drag = null
    press = null
    modal = { title, lines: body.split('|'), choices }
  }
  function stop() {
    if (!['ready', 'play'].includes(state)) return
    let old = state
    state = 'pause'
    dialog(
      level.name + ' · 暂停',
      '小狐快剑，熊猫重击，企鹅减速。|同级合成，保留落点伙伴，异级换位。|靠近彩蛋，破壳后获得新伙伴。|每漏一只扣一颗心，满血通关得三星。',
      [
        ['继续', () => (state = old)],
        ['重开本关', reset],
        ['关卡地图', () => navigate('map')],
      ],
    )
  }
  function end(win) {
    state = 'end'
    sound(win ? 'win' : 'lose')
    const score = hp === 6 ? 3 : hp >= 3 ? 2 : 1
    let info = '第 ' + wave + ' 波 · 击退 ' + kills + ' 只怪物'
    if (win) {
      stars[index] = Math.max(score, stars[index])
      refreshProgress()
      info +=
        '|' +
        '★'.repeat(score) +
        '☆'.repeat(3 - score) +
        '   剩余 ' +
        hp +
        ' 颗心'
      try {
        storage.write(saveKey, JSON.stringify(stars))
      } catch {
        info += '|未能存档，进度仅本次有效'
      }
    } else info += '|试试把同级伙伴合成在拐角处'
    const next = win && index + 1 < levels.length
    dialog(
      win
        ? index === levels.length - 1
          ? '全岛通关！'
          : '守岛成功！'
        : '营地失守',
      info,
      [
        next
          ? ['下一关 · ' + levels[index + 1].name, () => openLevel(index + 1)]
          : ['再来一局', reset],
        ['关卡地图', () => navigate('map')],
      ],
    )
  }
  function note(s) {
    msg = s
    until = ui + 1.6
  }
  function road(i, j) {
    return blocked.has(i + 9 * j) || (i === 7 && j >= 6)
  }
  function at(i, j) {
    return pets.find((p) => p.i === i && p.j === j)
  }
  function recruit(j) {
    let cells = []
    for (let y = firstRow; y < 12; y++)
      for (let i = 0; i < 9; i++)
        if (!road(i, y) && !at(i, y)) cells.push([i, y])
    if (!cells.length) {
      note('草地已满，请合成')
      return false
    }
    // Manual summons use a uniform draw. A hatch stays near its egg.
    const manual = j === undefined
    if (!manual)
      cells.sort(
        ([a, b], [x, y]) =>
          Math.abs(a - 6) + Math.abs(b - j) - Math.abs(x - 6) - Math.abs(y - j),
      )
    const [x, y] = cells[manual ? Math.floor(Math.random() * cells.length) : 0]
    const kind = roster[spawnIndex++ % roster.length]
    pets.push({ ...pet(x, y, kind), landed: ui, arrival: manual ? ui : null })
    ripple(X(x), Y(y), '#e3ff93')
    burst(X(x), Y(y))
    note(types[kind].name + '加入 · ' + types[kind].skill.split(' · ')[0])
    return true
  }
  function action() {
    if (state === 'ready') {
      state = 'play'
      if (guide === 3) guide = 4
      sound('start')
    } else if (state === 'play' && clock <= 0) {
      if (!recruit()) return sound('deny')
      if (guide === 4) finishGuide()
      sound('summon')
      clock = 8
    }
  }
  function control(x, y) {
    if (state === 'home' || state === 'map' || modal) y -= margin
    if (state === 'home' && x >= 330 && x < 390 && y >= 10 && y < 66)
      return 'sound'
    if (state === 'home') {
      if (x >= 120 && x <= 276 && y >= 642 && y <= 691) return 'tutorial'
      if (x >= 72 && x <= 324) {
        if (y >= 508 && y <= 569) return 'continue'
        if (y >= 581 && y <= 636) return 'map'
      }
      return null
    }
    if (state === 'map') {
      if (y >= 638 && y <= 690 && x >= 108 && x <= 288) return 'home'
      for (let k = 0; k < levels.length; k++) {
        const a = x - 14 - 188 * (k % 2),
          b = y - 102 - 174 * Math.floor(k / 2)
        if (a >= 0 && a <= 180 && b >= 0 && b <= 162) return k
      }
      return null
    }
    if (modal) {
      if (state === 'pause' && y >= 428 && y < 480) {
        if (x >= 72 && x <= 191) return 1
        if (x >= 205 && x <= 324) return 2
        return null
      }
      const k = Math.floor((y - 370) / 58)
      return x >= 72 &&
        x <= 324 &&
        k >= 0 &&
        k < Math.min(2, modal.choices.length) &&
        y - 370 - k * 58 < 52
        ? k
        : null
    }
    if (guide && x >= 302 && x <= 385 && y >= 72 && y <= 124) return 'skip'
    if (x >= 282 && x < 335 && y >= 0 && y < 60) return 'sound'
    if (x >= 335 && x < 396 && y >= 0 && y < 60) return 'pause'
    if (x >= 228 && x <= 385 && y >= height - 72 && y <= height) return 'action'
    return null
  }
  function target(p, x, y) {
    const i = Math.floor(x / 44),
      j = Math.floor((y - 84) / 44)
    const q = at(i, j)
    const swap = !!q && p.l !== q.l
    const error =
      guide === 1 && (i !== 2 || j !== 1)
        ? '拖到发光草格'
        : guide === 2 && (i !== 2 || j !== 4)
          ? '拖到小狐身上'
          : i < 0 || i > 8 || j < firstRow || j > 11
            ? '请放回草地'
            : road(i, j)
              ? i === 7 && j >= 6
                ? '蛋槽不能放置'
                : '道路不能放置'
              : q && q !== p && !swap && p.l === 5
                ? '已达最高级'
                : ''
    return { i, j, q, error, swap: swap && !error }
  }
  function down(id, x, y) {
    if (press || drag) return
    const key = control(x, y)
    if (key !== null) {
      press = { id, key, inside: true }
      return
    }
    if (modal || state === 'home' || state === 'map') return
    if (y < 60 || y >= height - 72) return
    y = boardY(y)
    const p = at(Math.floor(x / 44), Math.floor((y - 84) / 44))
    if (guide && (guide >= 3 || p?.kind !== 'panda')) {
      if (p) {
        sound('deny')
        note(guide >= 3 ? '请点击右下方按钮' : '请拖动熊猫')
      }
      return
    }
    if (p) {
      sound('pick')
      p.back = null
      drag = { p, x, y, id }
    }
  }
  function move(id, x, y) {
    if (press?.id === id) press.inside = control(x, y) === press.key
    if (drag?.id === id) Object.assign(drag, { x, y: boardY(y) })
  }
  function cancel(id) {
    if (press?.id === id) press = null
    if (drag?.id === id) drag = null
  }
  function up(id, x, y) {
    if (press?.id === id) {
      const { key } = press
      press = null
      if (control(x, y) !== key) return
      if (key === 'sound') return toggleAudio()
      if (key !== 'action')
        sound(
          state === 'map' && key > unlocked
            ? 'deny'
            : state === 'choice'
              ? 'merge'
              : 'tap',
        )
      if (key === 'map' || key === 'home') return navigate(key)
      if (key === 'skip') {
        finishGuide()
        return note('已跳过引导')
      }
      if (key === 'tutorial') return openLevel(0, true)
      if (key === 'continue') return openLevel(current)
      if (state === 'map') return openLevel(key)
      if (key === 'pause') return stop()
      if (key === 'action') {
        if (guide && guide < 3) {
          sound('deny')
          return note('请先按箭头拖动熊猫')
        }
        if (clock > 0) {
          sound('deny')
          return note('还需 ' + Math.ceil(clock) + ' 秒召唤')
        }
        if (state === 'ready') float('守岛开始！', 198, 253, '#ffeb78')
        return action()
      }
      const fn = modal.choices[key][1]
      modal = null
      return fn()
    }
    if (!drag || drag.id !== id) return
    y = boardY(y)
    const { p } = drag,
      { i, j, q, error, swap } = target(p, x, y)
    drag = null
    if (error) {
      sound('deny')
      p.back = { x, y, time: ui }
      note(error)
      return
    }
    p.landed = ui
    if (swap) {
      // Commit both cells now. Only the displaced partner's drawing slides back.
      q.back = { x: X(q.i), y: Y(q.j), time: ui }
      q.i = p.i
      q.j = p.j
      q.landed = ui
      p.i = i
      p.j = j
      sound('drop')
      ripple(X(q.i), Y(q.j), '#88faff')
      ripple(X(i), Y(j), '#88faff')
      note('已交换位置')
      return
    }
    if (!q || p === q) sound('drop')
    if (p === q) return note(types[p.kind].skill)
    if (!q) {
      if (guide === 1) {
        guide = 2
        note('布阵成功！现在合成')
      }
      p.i = i
      p.j = j
      ripple(X(i), Y(j), '#ecffce')
      return
    }
    pets.splice(pets.indexOf(p), 1)
    if (guide === 2) guide = 3
    q.l++
    sound('merge')
    q.landed = ui
    burst(X(i), Y(j))
    ripple(X(i), Y(j), '#ffed62')
    float('升至 ' + q.l + ' 级！', X(i), Y(j), '#ffef79')
    note(types[q.kind].name + '升至 ' + q.l + ' 级')
    if (q.l === 3 && !trait) {
      let old = state
      state = 'choice'
      dialog('选择进化方向', '本局所有伙伴获得强化', [
        [
          '烈焰 · 伤害 +50%',
          () => {
            trait = 'fire'
            state = old
          },
        ],
        [
          '疾风 · 转速 +60%',
          () => {
            trait = 'wind'
            state = old
          },
        ],
      ])
    }
  }
  function burst(x, y, kind = 'star') {
    for (let k = 0; k < 10; k++)
      particles.push({
        x,
        y,
        kind,
        v: Math.cos(k * 2.4) * 75,
        w: Math.sin(k * 2.4) * 75,
        start: ui,
        life: 0.42,
      })
  }
  function blades(p, fn) {
    let n = Math.min(4, p.l)
    for (let k = 0; k < n; k++) fn(p.a + (k * tau) / n)
  }
  function step(dt) {
    clock = Math.max(0, clock - dt)
    timer -= dt
    if (timer <= 0 && spawned < count()) {
      monster(-16)
      timer = 42 / pace()
    }
    for (let f of foes) {
      f.d += pace() * dt * (f.frost > 0 ? 0.7 : 1)
      f.frost = Math.max(0, f.frost - dt)
      f.flash -= dt
      if (f.d >= length) {
        sound('hurt')
        damageUntil = ui + 0.45
        float('−1 ♥', ...point(length), '#ff8a85')
        f.life = 0
        if (--hp <= 0) return end(false)
      }
    }
    for (let e of eggs) e.flash -= dt
    for (let p of pets) {
      p.a += dt * types[p.kind].speed * (trait === 'wind' ? 1.6 : 1)
      blades(p, (a) => {
        let u = Math.cos(a),
          v = Math.sin(a)
        function hit(o, x, y) {
          if (o.life <= 0 || o.flash > 0) return
          let dx = x - X(p.i),
            dy = y - Y(p.j),
            r = Math.max(17, Math.min(54, dx * u + dy * v))
          if (Math.hypot(dx - r * u, dy - r * v) > 18) return
          o.flash = 0.13
          const heavy = p.kind === 'panda' && ++p.hits % 3 === 0
          if (p.kind === 'penguin' && !o.j) o.frost = 1.2
          const damage =
            (heavy ? 2 : 1) *
            Math.ceil(2 ** (p.l - 1) * (trait === 'fire' ? 1.5 : 1))
          o.life -= damage
          sound(o.life > 0 ? 'hit' : o.j ? 'hatch' : 'kill')
          particles.push({ kind: 'hit', x, y, start: ui, life: 0.19 })
          if (heavy) {
            ripple(x, y, '#ffe499')
            float('重击 −' + damage, x, y, '#ffca65')
          } else if (o.life > 0 && damage > 1)
            float('−' + damage, x + 22, y + 9, '#fff4bc')
          if (o.life <= 0) {
            burst(x, y, o.j ? 'shell' : 'puff')
            if (o.j) recruit(o.j)
            else kills++
          }
        }
        for (let f of foes) hit(f, ...point(f.d))
        for (let e of eggs) hit(e, 330, Y(e.j))
      })
    }
    foes = foes.filter((f) => f.life > 0)
    eggs = eggs.filter((e) => e.life > 0)
    if (!foes.length && spawned === count()) {
      if (wave === level.waves) return end(true)
      wave++
      spawned = 0
      timer = 1
      note('第 ' + wave + ' 波来袭！')
    }
  }
  function paint(fill, w = 0, color = ink) {
    if (fill) {
      c.fillStyle = fill
      c.fill()
    }
    if (w) {
      c.strokeStyle = color
      c.lineWidth = w
      c.stroke()
    }
  }
  function oval(x, y, r, h, f, w, s) {
    c.beginPath()
    c.save()
    c.translate(x, y)
    c.scale(1, h / r)
    c.arc(0, 0, r, 0, tau)
    c.restore()
    paint(f, w, s)
  }
  function box(x, y, w, h, r, f, b, s) {
    c.beginPath()
    c.moveTo(x + r, y)
    c.arcTo(x + w, y, x + w, y + h, r)
    c.arcTo(x + w, y + h, x, y + h, r)
    c.arcTo(x, y + h, x, y, r)
    c.arcTo(x, y, x + w, y, r)
    c.closePath()
    paint(f, b, s)
  }
  function line(arr, f, w, s) {
    c.beginPath()
    for (let i = 0; i < arr.length; i += 2) c.lineTo(arr[i], arr[i + 1])
    if (f) c.closePath()
    paint(f, w, s)
  }
  function label(str, x, y, size = 15, color = white, stroke = 0, bg = ink) {
    c.font = '900 ' + size + 'px system-ui,sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    if (stroke) {
      c.lineWidth = stroke
      c.strokeStyle = bg
      c.strokeText(str, x, y)
    }
    c.fillStyle = color
    c.fillText(str, x, y)
  }
  function local(x, y, fn) {
    c.save()
    c.translate(x, y)
    fn()
    c.restore()
  }
  c.lineCap = c.lineJoin = 'round'
  function terrain() {
    c.save()
    box(
      0,
      boardTop,
      396,
      boardHeight,
      0,
      grad(boardTop, boardHeight, '#23575b', '#163e4b'),
    )

    // All relief is painted around the logical grid, including the two added upper rows.
    box(-8, boardTop + 3, 412, boardHeight + 12, 20, '#244e3b')
    box(
      -5,
      boardTop,
      406,
      boardHeight + 10,
      18,
      grad(boardTop, boardHeight + 10, '#a7bd65', '#627c3e'),
    )
    box(
      -3,
      boardTop - 2,
      402,
      boardHeight + 6,
      16,
      grad(boardTop - 2, boardHeight + 6, '#d5e99a', '#88b755'),
    )
    box(
      0,
      boardTop,
      396,
      boardHeight,
      0,
      grad(boardTop, boardHeight, '#c6e78a', '#91c766'),
    )
    for (let i = 0; i < 9; i++)
      for (let j = firstRow; j < 12; j++) {
        const x = X(i),
          y = Y(j),
          even = (i + j) % 2 === 0
        box(
          x - 22,
          y - 22,
          44,
          44,
          2,
          grad(
            y - 22,
            44,
            even ? '#cee98c' : '#bce17d',
            even ? '#a6d16a' : '#96c65d',
          ),
        )
        // Directional bevels are shallow enough to keep the board one lawn.
        line(
          [x - 20, y + 18, x - 20, y - 20, x + 18, y - 20],
          null,
          1,
          '#eff8bd5c',
        )
        line(
          [x + 21, y - 18, x + 21, y + 21, x - 18, y + 21],
          null,
          1.1,
          '#497d3c38',
        )
        if (!road(i, j)) {
          if ((i * 7 + j * 11) % 4 === 1) {
            oval(x - 9, y + 12, 8, 2.7, '#5e9f3e15')
            line(
              [
                x - 13,
                y + 12,
                x - 15,
                y + 7,
                x - 10,
                y + 10,
                x - 8,
                y + 5,
                x - 6,
                y + 10,
              ],
              null,
              1.2,
              '#639e43',
            )
            line([x - 11, y + 11, x - 9, y + 7], null, 1.1, '#edf6b3')
          }
          if ((i * 3 + j * 5) % 7 === 2) {
            oval(x + 13, y - 12, 3, 1.2, '#f0f6ad66')
            oval(x + 9, y - 10, 1.1, 0.7, '#739e4866')
          }
        }
      }
    box(0, boardTop, 396, boardHeight, 0, level.tint)

    // The visible turf wall sits inside the frame; the HUD covers y >= 612.
    box(
      0,
      boardTop,
      5,
      boardHeight,
      0,
      grad(boardTop, boardHeight, '#a9ce69', '#6a9343'),
    )
    box(
      391,
      boardTop,
      5,
      boardHeight,
      0,
      grad(boardTop, boardHeight, '#66893d', '#466c36'),
    )
    line([5, boardTop + 1, 5, 603], null, 1.5, '#e9f3af99')
    line([390, boardTop + 1, 390, 604], null, 1.3, '#46753588')
    box(3, 604, 390, 8, 2, grad(604, 8, '#698f43', '#426b36'))
    line([5, 603.5, 390, 603.5], null, 2, '#e0eea0')
    for (let x = 12; x < 393; x += 17) {
      line([x, 607, x + 3, 610], null, 1, '#a6be6d88')
      oval(x + 6, 609, 1.7, 0.8, '#2d58366b')
    }

    let path = []
    for (const s of route) path.push(s.x, s.y)
    path.push(...point(length))
    function pathAt(dy, width, color) {
      const shifted = path.map((v, k) => (k % 2 ? v + dy : v))
      line(shifted, null, width, color)
    }
    // A grass lip, dark cut wall, and sunlit lower edge make a shallow trench.
    pathAt(2, 49, '#4d7f3a66')
    pathAt(0, 47, '#6a9842')
    pathAt(1.5, 44, '#dfeca0')
    pathAt(0, 41, '#8c7445')
    pathAt(1.5, 38, '#c4a36b')
    pathAt(3, 33, '#efd4a0')
    pathAt(3.5, 25, '#f2dcae')

    function paver(x, y, flip, turn) {
      local(x, y, () => {
        if (turn) c.rotate(Math.PI / 2)
        const shift = flip ? 1.5 : -1.5
        // Thin dark joints sit below the stone faces instead of floating above.
        line(
          [-12, -5, -5, -8, 9, -6 + shift, 13, 0, 8, 7, -9, 6, -13, 1],
          '#a58a59',
        )
        line(
          [-11, -4, -5, -6, 8, -5 + shift, 11, 0, 7, 5, -8, 4, -11, 0],
          flip ? '#f8e9bf' : '#efdfb5',
        )
        line([-11, -4, -5, -6, 8, -5 + shift], null, 1.1, '#fff6d7')
        line([11, 0, 7, 5, -8, 4], null, 1, '#bba06d')
        if (flip) line([-2, -3, 1, -1, 0, 2], null, 0.6, '#c7af80')
      })
    }
    for (const s of route) {
      for (let d = 11; d < s.size - 8; d += 20)
        paver(s.x + s.u * d, s.y + s.v * d + 1, d % 3, !!s.u)
      if (s.size >= 88)
        local(s.x + (s.u * s.size) / 2, s.y + (s.v * s.size) / 2, () => {
          c.rotate(Math.atan2(s.v, s.u))
          line([-4, -6, 3, 0, -4, 6], null, 4, '#b88d55')
          line([-4, -6.5, 3, -0.5, -4, 5.5], null, 1.5, '#fff4c7')
        })
    }
    // Small tufts wrap the inner corners without entering route cell centers.
    for (let k = 1; k < route.length; k++) {
      const a = route[k - 1],
        b = route[k]
      if (a.u === b.u && a.v === b.v) continue
      const x = b.x + (b.u - a.u) * 25,
        y = b.y + (b.v - a.v) * 25
      if (
        x < 8 ||
        x > 386 ||
        y < boardTop + 17 ||
        y > 600 ||
        (x > 302 && x < 358 && y > 342)
      )
        continue
      oval(x + 1, y + 2, 5, 2, '#416b3840')
      line(
        [
          x - 4,
          y + 1,
          x - 5,
          y - 4,
          x - 1,
          y - 1,
          x + 1,
          y - 6,
          x + 3,
          y - 1,
          x + 5,
          y - 3,
        ],
        null,
        1.7,
        '#669c42',
      )
      line([x - 2, y, x + 1, y - 4], null, 1, '#edf4b0')
    }

    // Egg positions and the separate lane retain their original bounds.
    box(311, 352, 38, 260, 15, '#416b3e88')
    box(
      312,
      351,
      36,
      260,
      14,
      grad(351, 260, '#87ad5966', '#5d884c77'),
      1.5,
      '#e8f0a0',
    )
    line([315, 369, 315, 596], null, 1, '#39683c77')
    line([346, 369, 346, 596], null, 1, '#e9f0ac99')
    for (let j = 6; j < 12; j++) {
      oval(330, Y(j) + 17, 15, 4.5, '#3d683b35')
      line([320, Y(j) + 20, 340, Y(j) + 20], null, 0.8, '#d9e69b66')
    }

    function gate() {
      oval(5, 15, 25, 8, '#34563155')
      oval(1, 13, 21, 6, '#48633666')
      // Stone foundation and a darker side wall anchor the little camp.
      box(-18, 10, 36, 9, 4, '#9d8c65', 1.1, '#6c6649')
      box(-18, 8, 36, 7, 3, '#e9d7a3')
      line([-15, 9, 13, 9], null, 1.3, '#fff5cf')
      line([9, -8, 17, -3, 17, 11, 9, 15], '#bd824c', 1.2, '#8c673e')
      box(
        -14,
        -7,
        25,
        22,
        3,
        grad(-7, 22, '#fff1bc', '#e8b56c'),
        1.4,
        '#91643d',
      )
      box(-7, 1, 11, 14, 5, '#9d7146', 1, '#8a603b')
      box(-5, 3, 7, 12, 3, '#5f5140')
      oval(-2.5, 12, 3.2, 1.2, '#b58b52')
      box(6, -2, 4, 6, 1, '#66aeb1', 0.8, '#9a7047')
      line([7, -1, 7, 1], null, 0.8, '#dff5df')
      // A deep eave and two lit roof planes give the roof actual volume.
      line([-19, -4, -1, -22, 20, -5, 17, 0, -17, 0], '#9e4834')
      line([-19, -6, -1, -23, 2, -7], '#ffbf78', 1.3, '#a85636')
      line([-1, -23, 20, -6, 2, -7], '#ed7650', 1.3, '#a85636')
      line([-17, -6, -1, -21, 16, -7], null, 1.5, '#ffe0a0')
      line([4, -16, 12, -9], null, 1, '#ffad77')
      line([-8, -8, -2, -14, 5, -8], '#fff0bf', 0.8, '#c38850')
      label('♥', -1, -9, 10, '#e8644c')
      box(-16, 16, 29, 3, 1, '#f8e7b7')
    }
    local(...point(length), gate)

    function blossom(x, y, color, size = 1) {
      oval(x + 1.5, y + 4 * size, 4 * size, 1.5 * size, '#3c704b33')
      line([x, y + 3 * size, x - size, y + 7 * size], null, 1, '#4e8546')
      oval(x - 2 * size, y + 5 * size, 2.8 * size, size, '#6fa950')
      for (let k = 0; k < 5; k++) {
        const a = (k * tau) / 5
        oval(
          x + 2.5 * size * Math.cos(a),
          y + 2.5 * size * Math.sin(a) + size,
          2.2 * size,
          2 * size,
          '#bd8b6677',
        )
        oval(
          x + 2.5 * size * Math.cos(a),
          y + 2.5 * size * Math.sin(a),
          2.2 * size,
          2 * size,
          color,
        )
      }
      oval(x, y, 1.8 * size, 1.6 * size, '#eeb54e')
      oval(x - 0.6 * size, y - 0.6 * size, 0.7 * size, 0.6 * size, '#fff8cc')
    }
    function nearRoad(x, y, r) {
      for (const s of route) {
        const d = Math.max(
          0,
          Math.min(s.size, (x - s.x) * s.u + (y - s.y) * s.v),
        )
        if (Math.hypot(x - s.x - s.u * d, y - s.y - s.v * d) < 25 + r)
          return true
      }
      return x + r > 309 && x - r < 350 && y + r > 348 && y - r < 612
    }
    for (const [i, j] of [
      [3, 1],
      [6, 3],
      [0, 6],
      [4, 7],
      [8, 9],
      [1, 10],
    ]) {
      const x = X(i) + 14,
        y = Y(j) + 12
      if (!nearRoad(x, y, 5))
        blossom(x, y - 1, j % 2 ? '#fffce4' : '#ffd9a6', 0.78)
    }

    const leaves = [
      ['#d3ec90', '#8ac95e', '#3e9153', '#2c6849'],
      ['#c4edaf', '#70c99b', '#348c77', '#286556'],
      ['#f4dd91', '#bbcb60', '#74984b', '#466f42'],
      ['#e8f8dc', '#aed4b5', '#639e95', '#3b756f'],
      ['#ffe0aa', '#b8c578', '#6c9a65', '#426f58'],
      ['#ddd8f7', '#99b6a4', '#5b8c8c', '#416776'],
    ][index]
    function shrub(x, y, scale) {
      local(x, y, () => {
        c.scale(scale, scale)
        oval(5, 10, 22, 6, '#204d413b')
        oval(0, 6, 20, 8, leaves[3])
        for (const [a, b, r] of [
          [-12, 0, 11],
          [11, 1, 11],
          [-3, -7, 13],
          [9, -6, 8],
        ]) {
          oval(a + 1, b + 4, r, r * 0.8, leaves[3])
          oval(a, b, r, r * 0.86, grad(b - r, r * 2, leaves[1], leaves[2]))
          oval(a - 3, b - r * 0.42, r * 0.52, r * 0.28, leaves[0])
          oval(a - 5, b - r * 0.52, r * 0.17, r * 0.1, '#fffbdc77')
          line([a + 2, b + 1, a + 5, b - 2], null, 0.9, leaves[2])
        }
        oval(-2, 3, 8, 3, '#ffffff0d')
      })
    }
    function mushroom(x, y, scale) {
      local(x, y, () => {
        c.scale(scale, scale)
        oval(2, 6, 8, 2.5, '#294e3b44')
        box(
          -2.5,
          -1,
          5,
          8,
          2,
          grad(-1, 8, '#fff1ce', '#d1b788'),
          0.8,
          '#967b55',
        )
        line([-1.5, 1, -1.5, 5], null, 1, '#fff9e4')
        oval(0, 0, 8, 3.2, '#934c39')
        c.beginPath()
        c.moveTo(-8, 0)
        c.bezierCurveTo(-7, -10, 4, -12, 8, 0)
        c.quadraticCurveTo(0, 4, -8, 0)
        paint(grad(-9, 12, '#ffbf79', '#e56846'), 0.9, '#a95338')
        oval(-3, -5, 2, 1.4, '#fff5d4')
        oval(3, -3, 1.3, 1.2, '#fff1cf')
        line([-6, -2, -5, -5, -2, -7], null, 1, '#ffe5b0')
      })
    }
    // Full silhouettes hug the perimeter; route entries and the egg lane stay clear.
    for (const [x, y, size] of [
      [4, 24, 1.2],
      [-6, 62, 0.93],
      [394, 44, 1.32],
      [380, 13, 1.4],
      [-4, 149, 1.1],
      [6, 180, 1.2],
      [-6, 295, 0.93],
      [402, 166, 1.04],
      [390, 216, 1.26],
      [398, 246, 0.93],
      [0, 393, 1.05],
      [-9, 464, 1.14],
      [2, 556, 1.15],
      [11, 594, 1.27],
      [398, 371, 1.12],
      [390, 458, 1.31],
      [397, 488, 0.96],
      [394, 579, 1.22],
      [175, boardTop, 1.04],
      [335, boardTop + 4, 1.07],
      [46, 608, 1.2],
      [93, 615, 0.93],
      [225, 614, 1.12],
      [386, 607, 1.05],
    ]) {
      if (nearRoad(x, y, 13 * size)) continue
      shrub(x, y, size)
      if (x < 25 || x > 371) {
        const inward = x < 25 ? 1 : -1
        oval(x + inward * 7, y + 1, 3.7, 4.4, '#bc4630')
        oval(x + inward * 7, y - 1, 3.6, 3.5, '#ff7250')
        oval(x + inward * 7 - 1, y - 2, 1.4, 1, '#ffe39a')
        blossom(x + inward * 12, y - 7, '#fff6d8', 0.82)
      } else {
        blossom(x - 4, y - 10, '#fff2cc', 0.95)
        blossom(x + 8, y - 4, '#ffd4be', 0.72)
      }
    }
    for (const [x, y, scale] of [
      [8, 211, 0.9],
      [386, 278, 0.85],
      [9, 442, 0.78],
      [385, 525, 0.85],
    ])
      if (!nearRoad(x, y, 8)) mushroom(x, y, scale)
    c.restore()
  }

  function buddy(p, colors) {
    const panda = p.kind === 'panda'
    const edge = panda ? '#36434a' : '#234b68'
    if (panda) {
      // Small charcoal paws sit behind a soft ivory tummy.
      oval(0, 7, 10.5, 9, grad(-2, 18, '#45535a', '#202e37'), 1.4, edge)
      oval(0, 7.5, 7.2, 7.5, grad(0, 15, '#fffef3', '#d7e3d6'))
      for (const s of [-1, 1]) {
        local(s * 10, 8, () => {
          c.rotate(s * -0.25)
          oval(0, 0, 4.3, 6.4, grad(-6, 12, '#4c5b63', '#23323b'), 1.2, edge)
          oval(-s * 0.8, -2, 1.1, 2.6, '#72818a66')
        })
        oval(s * 7.6, 14.1, 5.2, 2.2, '#26343d', 1.1, edge)
        oval(s * 7.8 - 0.6, 13.5, 2.4, 0.7, '#71818a')
      }
      // Rounded ears remain distinct from the broad white forehead.
      for (const s of [-1, 1]) {
        oval(
          s * 12.1,
          -15.3,
          5.5,
          5.2,
          grad(-21, 11, '#52636b', '#25343e'),
          1.5,
          edge,
        )
        oval(s * 12.3, -15.1, 2.8, 2.8, '#718088')
        oval(s * 12.6, -14.5, 1.9, 2.1, '#a5afb166')
      }
      c.beginPath()
      c.moveTo(0, -17)
      c.bezierCurveTo(10, -17, 16, -13, 16.5, -5)
      c.bezierCurveTo(18.4, 1, 14, 7.5, 7, 8.4)
      c.bezierCurveTo(3, 9.3, -3, 9.3, -7, 8.4)
      c.bezierCurveTo(-14, 7.5, -18.4, 1, -16.5, -5)
      c.bezierCurveTo(-16, -13, -10, -17, 0, -17)
      c.closePath()
      paint(grad(-17, 27, '#fffef5', '#d7e2d7'), 1.7, edge)
      oval(-4, -12.7, 7.6, 2.1, '#ffffffb3')
      for (const s of [-1, 1]) {
        local(s * 7.4, -3.7, () => {
          c.rotate(s * 0.32)
          oval(0, 0, 4.6, 5.8, grad(-6, 12, '#4b5a61', '#25323c'))
          oval(-s * 0.5, -0.1, 2.5, 3.5, '#152c36')
          oval(-s * 0.5 - 0.8, -1.6, 1.15, 1.4, '#ffffff')
          oval(-s * 0.5 + 0.7, 1.4, 0.65, 0.7, '#8cdbcf')
        })
        oval(s * 11.5, 3.4, 2.5, 1.2, '#f0a0a080')
      }
      oval(0, 3.8, 5.2, 3.3, '#fffdf0')
      oval(0, 2.1, 2.4, 1.6, '#293b43')
      oval(-0.6, 1.6, 0.8, 0.4, '#b8d5d4')
      c.beginPath()
      c.moveTo(-2.9, 5)
      c.quadraticCurveTo(-0.8, 6.8, 0, 3.8)
      c.quadraticCurveTo(0.8, 6.8, 2.9, 5)
      paint(null, 1, '#43534f')
      // Two emerald bamboo leaves form a little asymmetric hair clip.
      line([6.3, -14.9, 9.6, -20.9], null, 1.2, '#397657')
      c.beginPath()
      c.moveTo(8.1, -17.6)
      c.quadraticCurveTo(4.7, -17.5, 3.9, -21.1)
      c.quadraticCurveTo(8.4, -21.2, 8.1, -17.6)
      paint(grad(-21, 5, '#a0e29a', '#399b6e'), 0.7, '#397657')
      c.beginPath()
      c.moveTo(8.8, -18.9)
      c.quadraticCurveTo(10.9, -22.1, 14.8, -20.4)
      c.quadraticCurveTo(13.6, -16.8, 8.8, -18.9)
      paint(grad(-22, 6, '#a7e89e', '#3b9d6e'), 0.7, '#397657')
      line([9.3, -19, 13.3, -20], null, 0.6, '#d2f2b6')
      line([7.5, -18.4, 5.3, -20.3], null, 0.6, '#d2f2b6')
    } else {
      // A pear-shaped sea-blue silhouette and broad flippers read at grid scale.
      for (const s of [-1, 1]) {
        c.beginPath()
        c.moveTo(s * 9, -1)
        c.bezierCurveTo(s * 15, -1, s * 19, 5, s * 18, 11)
        c.quadraticCurveTo(s * 15, 13, s * 10, 6)
        c.closePath()
        paint(grad(-1, 14, '#4d9db9', '#245572'), 1.3, edge)
        line([s * 14.4, 3.2, s * 16.5, 8], null, 1, '#8ecbd266')
        oval(
          s * 7.7,
          14.2,
          5.8,
          2.1,
          grad(12, 5, '#ffe18b', '#e2a33f'),
          1.2,
          '#936a35',
        )
        line([s * 8.7, 13.6, s * 9.3, 15], null, 0.6, '#bd8537')
      }
      c.beginPath()
      c.moveTo(0, -18)
      c.bezierCurveTo(10.5, -18, 13.5, -10.5, 13.2, -3)
      c.bezierCurveTo(14, 3, 16.5, 10, 11.6, 13.6)
      c.bezierCurveTo(7, 16.7, -7, 16.7, -11.6, 13.6)
      c.bezierCurveTo(-16.5, 10, -14, 3, -13.2, -3)
      c.bezierCurveTo(-13.5, -10.5, -10.5, -18, 0, -18)
      c.closePath()
      paint(grad(-18, 34, '#69b4c8', '#2b617e'), 1.7, edge)
      // A single swept feather gives the crown a playful, original silhouette.
      c.beginPath()
      c.moveTo(-3.8, -16)
      c.quadraticCurveTo(-4.5, -20.4, 1.6, -21)
      c.quadraticCurveTo(-0.6, -19.7, 0.3, -18.5)
      c.quadraticCurveTo(2.3, -20.5, 5.3, -19.6)
      c.quadraticCurveTo(3.1, -18.3, 3.6, -16.5)
      c.closePath()
      paint(grad(-21, 6, '#8dcdd5', '#4c9bb5'), 1.1, edge)
      // A split ivory mask curves into the bright tummy.
      c.beginPath()
      c.moveTo(0, -8.1)
      c.bezierCurveTo(-4.2, -16, -11.5, -10.4, -10.7, -3.4)
      c.bezierCurveTo(-10.4, 2, -13.3, 8.4, -9, 12)
      c.bezierCurveTo(-5.5, 15.3, 5.5, 15.3, 9, 12)
      c.bezierCurveTo(13.3, 8.4, 10.4, 2, 10.7, -3.4)
      c.bezierCurveTo(11.5, -10.4, 4.2, -16, 0, -8.1)
      c.closePath()
      paint(grad(-12, 28, '#fffff4', '#d7e9df'))
      oval(-5.8, -13.5, 4.3, 1.1, '#c0eced5c')
      for (const s of [-1, 1]) {
        oval(s * 6.1, -3.5, 2.7, 3.8, '#234451')
        oval(s * 6.1 - 0.8, -5.1, 1.15, 1.45, '#ffffff')
        oval(s * 6.1 + 0.7, -1.8, 0.65, 0.7, '#81d7da')
        oval(s * 9.1, 2.8, 2.5, 1.25, '#f1a0a080')
      }
      c.beginPath()
      c.moveTo(-3.9, 2.4)
      c.quadraticCurveTo(0, -0.3, 3.9, 2.4)
      c.quadraticCurveTo(2.8, 5.6, 0, 6.1)
      c.quadraticCurveTo(-2.8, 5.6, -3.9, 2.4)
      c.closePath()
      paint(grad(1, 5, '#ffe69b', '#eca543'), 1, '#a17339')
      line([-2.6, 2.9, 2.6, 2.9], null, 0.8, '#fff0b8')
      line([-2.4, 4.4, 0, 5, 2.4, 4.4], null, 0.7, '#c38939')
    }
    // Level-colored neckwear links all three companions to the merge tiers.
    c.beginPath()
    c.moveTo(6.6, 8.5)
    c.lineTo(10.6, 8.3)
    c.lineTo(12.5, 14.1)
    c.lineTo(10.4, 13.5)
    c.lineTo(8.6, 15.3)
    c.closePath()
    paint(grad(8, 8, colors[1], colors[2]), 1, '#694c45')
    box(
      -10.3,
      7.4,
      20.6,
      4.5,
      2.2,
      grad(7, 5, colors[0], colors[2]),
      1,
      '#694c45',
    )
    line([-7.5, 8.4, 6.8, 8.4], null, 0.9, '#fff9dc99')
    oval(7.3, 9.8, 2.4, 2.2, grad(8, 4, colors[0], colors[1]), 0.8, '#805841')
    // Keep the same opaque, readable level badge as the fox.
    oval(0, 18, 8, 7, '#1b5559', 1.4, '#fff3bd')
    oval(-2, 14.4, 3, 0.8, '#80beb299')
    label(p.l, 0, 18.4, 11.5, '#fffbe3', 1.4, '#1b5559')
  }

  function drawPartner(p, x, y) {
    const colors = [
      null,
      ['#ffd57e', '#ff994b', '#d85a35'],
      ['#a9f4ff', '#59cbea', '#327fa9'],
      ['#eed0ff', '#bf88ef', '#8150af'],
      ['#ffb8c5', '#f77191', '#ba405e'],
      ['#fff3a3', '#ffc747', '#d38b29'],
    ][p.l]
    local(x, y, () => {
      oval(5, 16, 23, 8, '#21372942')
      oval(3, 16, 17, 6, '#243b2b67')
      oval(2, 15, 11, 4, '#172c2f70')
      blades(p, (a) =>
        local(3, 8, () => {
          c.rotate(a)
          line([16, 0, 51, 0], null, 7, '#222e3840')
        }),
      )
      // The arcs follow the same angle as the actual collision blades.
      blades(p, (a) => {
        local(0, 0, () => {
          c.rotate(a)
          for (let k = 3; k >= 1; k--) {
            c.beginPath()
            c.arc(0, 0, 48, -0.16 - k * 0.18, -0.08)
            c.strokeStyle =
              trait === 'fire'
                ? `rgba(255,173,63,${0.045 + (4 - k) * 0.035})`
                : `rgba(215,251,255,${0.045 + (4 - k) * 0.035})`
            c.lineWidth = 3 + k * 2.5
            c.stroke()
          }
          // A dark lower bevel, bright spine, and blue face give the steel thickness.
          line([14, 0, 27, 0], null, 5, '#68423b')
          line([15, -1, 25, -1], null, 2, '#d39457')
          for (let q = 16; q < 25; q += 3)
            line([q, -2, q, 2], null, 0.7, '#ffe2a2')
          if (p.kind === 'panda') {
            line([24, 0, 50, 0], null, 8, '#493831')
            line([24, 0, 49, 0], null, 5, '#bf853a')
            box(
              39,
              -12,
              14,
              24,
              4,
              grad(-12, 24, '#e5edf1', '#577588'),
              2,
              '#293b4e',
            )
            box(41, -5, 10, 10, 2, '#edb449', 1.5, '#805127')
            box(44, -2, 4, 4, 1, '#fff7b3')
            return
          }
          if (p.kind === 'penguin') {
            line([23, 0, 44, 0], null, 6, '#244b76')
            line([23, 0, 44, 0], null, 3, '#8edef4')
            line([34, 0, 44, -9, 55, 0, 44, 9], '#48b9f7', 1.7, '#25587a')
            line([34, 0, 44, -9, 55, 0, 43, -2], '#d8ffff')
            spark(44, 0, 6, '#fff')
            return
          }
          line(
            [26, -5, 46, -5, 55, 0, 46, 5, 26, 5],
            trait === 'fire' ? '#ffbd58' : '#e6faff',
            1.6,
            '#25485e',
          )
          line(
            [28, 0, 54, 0, 46, 4, 28, 4],
            trait === 'fire' ? '#f47b42' : '#83c8dc',
          )
          line([29, -3, 45, -3, 50, -0.5], null, 1.2, '#ffffff')
          line(
            [29, 0, 51, 0],
            null,
            0.6,
            trait === 'fire' ? '#fff0a1' : '#f8ffff',
          )
          box(
            23,
            -8,
            5,
            16,
            2,
            grad(-8, 16, '#fff0a4', '#d68b32'),
            1.3,
            '#93653a',
          )
          const glint = (ui * 1.3 + p.i * 0.33) % 1
          if (glint < 0.55)
            spark(30 + glint * 36, -2, Math.sin(glint * 5.7) * 5, '#ffffff')
          oval(24.5, -5, 1.2, 1.2, '#ffffff')
          oval(13, 0, 3, 3, '#f4bf54', 1, '#8c6039')
        })
      })
      const breath = Math.sin(ui * 3.7 + p.i + p.j) * 0.028
      c.scale(1.04 - breath, 1.04 + breath)
      c.translate(0, -0.8 + breath * 14)
      if (p.kind !== 'fox') return buddy(p, colors)
      // A broad curled tail remains visible beside the body at grid scale.
      local(10, 9, () => {
        c.rotate(Math.sin(ui * 3 + p.i * 0.8) * 0.065)
        c.beginPath()
        c.moveTo(-1, 6)
        c.bezierCurveTo(8, 14, 20, 7, 19, -4)
        c.bezierCurveTo(20, -10, 14, -15, 12, -16)
        c.bezierCurveTo(15, -4, 3, -8, -2, 1)
        c.closePath()
        paint(grad(-15, 28, colors[0], colors[2]), 1.6, '#694738')
        c.beginPath()
        c.moveTo(12, -16)
        c.bezierCurveTo(20, -11, 21, -3, 17, 2)
        c.lineTo(13, 0)
        c.lineTo(12, 3)
        c.lineTo(9, -1)
        c.bezierCurveTo(13, -4, 15, -7, 12, -16)
        paint(grad(-15, 18, '#fffef1', '#f5d9b1'))
        c.beginPath()
        c.moveTo(2, 7)
        c.quadraticCurveTo(10, 9, 15, 3)
        c.strokeStyle = colors[0]
        c.lineWidth = 1.5
        c.stroke()
      })
      // Low body, paws, and a cream bib.
      oval(0, 9, 12, 11, grad(-2, 22, colors[1], colors[2]), 1.7, '#684736')
      oval(0, 10, 7, 8, grad(2, 16, '#fffdf0', '#eacba1'))
      for (let s of [-1, 1]) {
        oval(s * 8, 17, 5.5, 3.5, '#d59868', 1, '#795441')
        oval(s * 8 - 0.5, 15.7, 5, 2.6, '#fff0cf')
      }
      // Ears have a dark rim, colored outer face, pink recess, and lit edge.
      for (let s of [-1, 1]) {
        c.beginPath()
        c.moveTo(s * 5, -9)
        c.quadraticCurveTo(s * 8, -20, s * 16, -23)
        c.quadraticCurveTo(s * 19, -14, s * 16, -4)
        c.closePath()
        paint(grad(-23, 21, colors[0], colors[1]), 1.7, '#684736')
        line([s * 9, -10, s * 14.8, -19, s * 15, -7], '#b85e62')
        line([s * 11, -10, s * 14.8, -16, s * 14, -8], '#f8b4a8')
        line([s * 7.5, -11, s * 14.5, -21], null, 1, '#fff0bc')
      }
      // The cheek tufts form the silhouette instead of a flat circular head.
      c.beginPath()
      c.moveTo(0, -15)
      c.bezierCurveTo(10, -15, 16, -12, 17, -5)
      c.lineTo(20, 0)
      c.lineTo(16, 1)
      c.lineTo(18, 4)
      c.bezierCurveTo(10, 12, -10, 12, -18, 4)
      c.lineTo(-16, 1)
      c.lineTo(-20, 0)
      c.lineTo(-17, -5)
      c.bezierCurveTo(-16, -12, -10, -15, 0, -15)
      c.closePath()
      paint(grad(-15, 27, colors[0], colors[2]), 1.8, '#684736')
      oval(-4, -11, 8, 2.5, '#ffffff45')
      for (let s of [-1, 1]) {
        c.beginPath()
        c.moveTo(0, 3)
        c.quadraticCurveTo(s * 7, 3, s * 15, -2)
        c.quadraticCurveTo(s * 19, 6, s * 5, 9)
        c.quadraticCurveTo(s * 1, 10, 0, 5)
        c.closePath()
        paint(grad(-2, 12, '#fffef4', '#f3d8af'))
        oval(s * 7, -3.5, 3.3, 4.4, '#5a3a3c')
        oval(s * 7, -3.2, 2.6, 3.5, '#252e37')
        oval(s * 7 - 0.9, -5, 1.25, 1.5, '#ffffff')
        oval(s * 7 + 0.8, -1.6, 0.65, 0.7, '#8edbd8')
        oval(s * 12, 3, 2.8, 1.35, '#ee8e7b99')
      }
      oval(0, 3, 2.5, 1.8, '#543b38')
      oval(-0.7, 2.4, 0.8, 0.45, '#fff4e0')
      c.beginPath()
      c.moveTo(-3.2, 6)
      c.quadraticCurveTo(-1, 8, 0, 5)
      c.quadraticCurveTo(1, 8, 3.2, 6)
      c.strokeStyle = '#684736'
      c.lineWidth = 1
      c.stroke()
      // The opaque badge keeps the level readable over both tail and body.
      oval(0, 18, 8, 7, '#1b5559', 1.4, '#fff3bd')
      oval(-2, 14.4, 3, 0.8, '#80beb299')
      label(p.l, 0, 18.4, 11.5, '#fffbe3', 1.4, '#1b5559')
    })
  }
  function enemy(f) {
    const [x, y] = point(f.d)
    const hit = Math.max(0, Math.min(1, f.flash / 0.13))
    const wobble = Math.sin(ui * 8 + f.d * 0.03)
    const palette = [
      null,
      ['#c9a1ec', '#9367bd', '#604087'],
      ['#a0d9eb', '#578fb8', '#35587e'],
      ['#ffb0b5', '#db7481', '#9d465b'],
      ['#abb7db', '#6c7fae', '#414e79'],
      ['#e79db5', '#a64f78', '#70354e'],
    ][wave]
    local(x, y, () => {
      if (f.frost > 0) {
        oval(0, 14, 21, 9, '#6beafa99', 2, '#edffff')
        for (const side of [-1, 1]) spark(side * 17, -6, 6, '#eaffff')
      }
      oval(4, 17, 20, 6, '#352b3f49')
      oval(1, 17, 15, 4, '#31202b69')
      local(0, 16, () => {
        c.scale(1 + hit * 0.27, 1 - hit * 0.24)
        c.rotate(wobble * 0.025 + Math.sin(hit * Math.PI * 3) * 0.07)
        c.translate(0, -16 + Math.abs(wobble) * -1.2)
        for (let s of [-1, 1]) {
          oval(s * 10, 15, 6, 3, palette[2], 1, '#514252')
          c.beginPath()
          c.moveTo(s * 7, -10)
          c.quadraticCurveTo(s * 13, -14, s * 14, -21)
          c.quadraticCurveTo(s * 20, -12, s * 15, -5)
          c.closePath()
          paint(grad(-21, 17, '#fff5ca', '#d89e57'), 1.4, '#71534b')
        }
        box(
          -17,
          -13,
          34,
          30,
          12,
          grad(
            -13,
            30,
            hit > 0 ? '#ffdeca' : palette[0],
            hit > 0 ? '#ef847a' : palette[2],
          ),
          1.8,
          '#514252',
        )
        oval(-5, -9, 8, 2.5, '#ffffff40')
        oval(0, 10, 11, 6, '#ffffff18')
        for (let s of [-1, 1]) {
          oval(s * 8, -2, 4, 4.5, '#fff4d1')
          oval(s * 7.5, -1, 1.8, 2.6, '#423a4a')
          oval(s * 7.5 - 0.5, -2, 0.65, 0.8, '#ffffff')
          line([s * 4, -7, s * 12, -9], null, 1.6, '#514252')
          oval(s * 12, 3, 2.3, 1.1, '#f49a9899')
        }
        box(-10, 5, 20, 12, 5, '#49394999')
        label(f.life, 0, 11, 12, '#fffdeb', 1.5, '#503b55')
      })
    })
  }
  function egg(e) {
    const hit = Math.max(0, Math.min(1, e.flash / 0.13))
    local(330, Y(e.j), () => {
      oval(3, 16, 17 + hit * 2, 6, '#59412c64')
      oval(1, 16, 13, 4, '#3f331d7a')
      local(0, 17, () => {
        c.scale(1 + hit * 0.2, 1 - hit * 0.2)
        c.rotate(Math.sin(hit * Math.PI * 4) * 0.1)
        c.translate(0, -17)
        c.beginPath()
        c.moveTo(0, -20)
        c.bezierCurveTo(8, -20, 16, -6, 16, 4)
        c.bezierCurveTo(16, 23, -16, 23, -16, 4)
        c.bezierCurveTo(-16, -6, -8, -20, 0, -20)
        c.closePath()
        paint(
          grad(
            -20,
            40,
            hit > 0 ? '#fffef3' : e.j % 2 ? '#ffe2a4' : '#fff4a8',
            hit > 0 ? '#ffd39a' : e.j % 2 ? '#d66a28' : '#d88b21',
          ),
          1.8,
          '#95653e',
        )
        oval(-3, -5, 10, 11, '#fff8c84d')
        oval(-5.5, -11, 3.2, 5.5, '#fffef0bf')
        oval(-7, -13, 1.1, 1.8, '#ffffff')
        oval(8, -2, 4.5, 5.5, '#f7a482')
        oval(-9, 5, 3.3, 4, '#fff5bc')
        oval(5, 11, 5, 3, '#fff5bc')
        oval(3, -13, 2, 2.5, '#f6ba6a')
        if (hit > 0) {
          line([-3, -16, -1, -10, -5, -7, -1, -3], null, 1.2, '#a26a48')
          line([11, 7, 7, 4, 10, 0], null, 1.1, '#a26a48')
        }
        box(-11, -3, 22, 16, 7, '#865738a8')
        label(e.life, 0, 5, 14, '#fffdf0', 1.5, '#785334')
      })
    })
  }

  // Cache the static board once, at the same pixel density as the visible canvas.
  function ground() {
    if (!makeLayer) return terrain()
    if (!landscape) {
      const screen = c
      landscape = makeLayer()
      landscape.width = 1188
      landscape.height = boardHeight * 3
      c = landscape.getContext('2d')
      c.scale(3, 3)
      c.translate(0, -boardTop)
      c.lineCap = c.lineJoin = 'round'
      terrain()
      c = screen
    }
    c.drawImage(landscape, 0, boardTop, 396, boardHeight)
  }
  function spark(x, y, r, color) {
    line(
      [
        x,
        y - r,
        x + r * 0.24,
        y - r * 0.24,
        x + r * 0.8,
        y,
        x + r * 0.24,
        y + r * 0.24,
        x,
        y + r,
        x - r * 0.24,
        y + r * 0.24,
        x - r * 0.8,
        y,
        x - r * 0.24,
        y - r * 0.24,
      ],
      color,
    )
  }
  function effects() {
    for (const b of particles) {
      const k = (ui - b.start) / b.life
      if (k >= 1) continue
      local(b.x, b.y, () => {
        c.globalAlpha = Math.min(1, (1 - k) * 2.2)
        if (b.kind === 'text')
          label(b.text, 0, -24 - 27 * Math.sqrt(k), 17, b.color, 4)
        else if (b.kind === 'ring')
          oval(0, 4, 14 + 30 * k, 10 + 23 * k, null, 4 * (1 - k), b.color)
        else if (b.kind === 'hit') {
          c.rotate(0.68)
          oval(0, 0, 2 + 3 * k, 28 * (1 - k), white)
          spark(0, 0, 14 * (1 - k), '#ffdf33')
        } else if (b.kind === 'shell') {
          c.translate(b.v * k * 0.58, b.w * k * 0.4 + 66 * k * k - 58 * k)
          c.rotate(b.v * 0.04 + k * 6)
          line([-5, -4, 4, -2, 2, 4, -3, 3], '#ffcd63', 1, '#b56b35')
          line([-4, -3, 3, -2, -1, 0], '#fff4cf')
        } else if (b.kind === 'puff') {
          const r = 9 * (1 - k) + 1
          const x = b.v * (0.09 + k * 0.29),
            y = b.w * (0.09 + k * 0.29) - 16 * k
          oval(x, y, r, r, '#e6cef8', 1.2, '#775399')
          oval(x - 1, y - 2, r * 0.56, r * 0.38, white)
        } else
          spark(
            b.v * k * 0.55,
            b.w * k * 0.55 + 24 * k * k - 16 * k,
            7 * (1 - k) + 1,
            '#fff993',
          )
      })
    }
  }
  function placement() {
    const { p, x, y } = drag
    const { i, j, q, error, swap } = target(p, x, y)
    for (const other of pets)
      if (guide !== 1 && other !== p && other.l === p.l && p.l < 5) {
        const r = 20 + Math.sin(ui * 6) * 2
        box(
          X(other.i) - r,
          Y(other.j) - r,
          r * 2,
          r * 2,
          12,
          '#ffdc4955',
          3,
          '#fff384',
        )
      }
    if (i < 0 || i > 8 || j < firstRow || j > 11) return
    const color = error
      ? '#ff685c'
      : swap
        ? '#70eaff'
        : q && q !== p
          ? '#ffe553'
          : '#61fff4'
    if (swap) {
      const sx = X(p.i),
        sy = Y(p.j)
      box(sx - 21, sy - 21, 42, 42, 9, '#155a78aa', 2, color)
      for (const sign of [1, -1]) {
        const yy = sy + sign * 5
        line(
          [
            sx - 11 * sign,
            yy,
            sx + 11 * sign,
            yy,
            sx + 6 * sign,
            yy - 5 * sign,
          ],
          null,
          3,
          white,
        )
      }
    }
    if (!error) oval(X(i), Y(j), 54, 54, '#03565935', 1.8, '#ffffffac')
    box(X(i) - 21, Y(j) - 21, 42, 42, 9, color + '77', 3, white)
    box(X(i) - 19, Y(j) - 19, 38, 38, 8, null, 2, color)
    if (error)
      for (const a of [-1, 1])
        line(
          [X(i) - 11, Y(j) - 11 * a, X(i) + 11, Y(j) + 11 * a],
          null,
          5,
          '#c12d40',
        )
  }
  function lifted() {
    const { p, x, y } = drag
    const { q, error, swap } = target(p, x, y)
    const merge = q && q !== p && !error && !swap
    const tip =
      (guide && error ? '沿箭头拖动' : error) ||
      (swap
        ? '松手交换位置'
        : merge
          ? '合成 ' + (p.l + 1) + ' 级' + types[q.kind].name
          : q === p
            ? '拖至高亮伙伴'
            : '松手放置')
    const tx = Math.max(68, Math.min(x, 328)),
      ty =
        y < boardTop + (guide ? 215 : 116)
          ? Math.max(boardTop + 93, y + 57)
          : Math.min(587, y - 90)
    oval(x, y + 9, 21, 7, '#173f4555')
    local(x, Math.max(boardTop + 40, y - 38), () => {
      c.scale(1.14, 1.14)
      drawPartner(p, 0, 0)
    })
    box(
      tx - 63,
      ty - 13,
      126,
      27,
      13,
      error && !guide ? '#ab3342' : merge ? '#965312' : '#164957',
      1.8,
      white,
    )
    label(tip, tx, ty, 14)
  }
  function unit(p) {
    let x = X(p.i),
      y = Y(p.j)
    if (p.back) {
      const k = Math.max(0, 1 - (ui - p.back.time) / 0.2) ** 2
      x += (p.back.x - x) * k
      y += (p.back.y - y) * k
      if (!k) p.back = null
    }
    if (p.arrival != null && ui - p.arrival < 1.8) {
      const age = ui - p.arrival
      local(x, y, () => {
        c.globalAlpha = Math.min(1, (1.8 - age) * 3)
        oval(0, 7, 21 + 3 * Math.sin(age * 9), 17, '#fff49866', 2.6, '#ffff9a')
        const dy = p.j === firstRow ? 34 : -34
        box(-20, dy - 9, 40, 18, 9, '#176050', 1.4, '#fff4be')
        label('新', 0, dy, 12)
      })
    }
    const k = Math.min(1, (ui - (p.landed ?? -1)) / 0.36)
    const squash = Math.sin(k * Math.PI * 3) * (1 - k) * 0.25
    const bounce = Math.sin(k * Math.PI) * Math.pow(1 - k, 2) * 23
    local(x, y - bounce, () => {
      c.scale(1 + squash, 1 - squash)
      drawPartner(p, 0, 0)
    })
  }
  function guidePath() {
    const from = guide === 1 ? [3, 8] : [2, 1]
    const x = X(from[0]),
      y = Y(from[1]),
      dest = Y(guide === 1 ? 1 : 4)
    const beat = Math.sin(ui * 5) * 2
    if (!drag) oval(x, y, 29 + beat, 29 + beat, null, 3, '#fff9ac')
    box(
      87,
      dest - 23,
      46,
      46,
      10,
      guide === 1 ? '#fdf77099' : null,
      4,
      '#156550',
    )
    box(87, dest - 23, 46, 46, 10, null, 2.2, '#ffffac')
    if (guide === 1) label('+', 110, dest, 27, '#fffed6', 3, '#247559')
    const direction = guide === 1 ? -1 : 1
    const path = (k) => {
      const dx = guide === 1 ? 50 * Math.sin(Math.PI * k) : 0
      return [x + (110 - x) * k + dx, y + (dest - y) * k]
    }
    for (let n = 0; n < 22; n++) {
      const k = ((n + ui * 2) % 22) / 22
      if (k < 0.13 || k > 0.87 || (guide === 2 && n % 3)) continue
      oval(...path(k), 3, 3, '#fff5a5', 1.3, '#496c42')
    }
    if (drag) return
    local(...path(0.24 + 0.49 * ((ui * 0.75) % 1)), () => {
      c.scale(1, direction)
      line([-10, -4, 0, 5, 10, -4], null, 9, '#395747')
      line([-10, -4, 0, 5, 10, -4], null, 5, '#ffed64')
    })
  }
  function guidePanel() {
    const [title, body] = [
      ['拖动布阵', '把熊猫拖到箭头指向的金色格子'],
      ['同级合成', '把熊猫拖到小狐身上，合成 2 级小狐'],
      ['守住营地', '点「开始守岛」，伙伴会自动攻击'],
      ['召唤伙伴', '点「召唤伙伴」，新伙伴会随机落位'],
    ][guide - 1]
    box(12, 73, 372, 76, 17, '#142d39aa')
    box(12, 69, 372, 76, 17, grad(69, 76, '#255c6a', '#15384b'), 2, '#ffe5a3')
    label(guide + ' / 4', 49, 93, 15, '#9de2dd')
    label(title, 135, 93, 19, '#ffe697')
    label(body, 198, 124, 15, white)
    box(
      303,
      78,
      68,
      32,
      14,
      press?.key === 'skip' && press.inside ? '#163444' : '#426e7a',
      1,
      '#90b6b6',
    )
    label('跳过', 337, 94, 14)
    if (guide >= 3) {
      box(225, height - 65, 161, 61, 19, null, 3, '#ffef8e')
      local(305, height - 88 + Math.sin(ui * 5) * 3, () => {
        line([-13, -6, 0, 5, 13, -6], null, 10, '#75411a')
        line([-13, -6, 0, 5, 13, -6], null, 6, '#ffed66')
      })
    }
  }
  function draw() {
    if (state === 'home' || state === 'map') {
      box(
        0,
        0,
        396,
        height,
        0,
        grad(
          0,
          height,
          state === 'home' ? '#8ad8e4' : '#b8e6dc',
          state === 'home' ? '#2b879b' : '#438f8f',
        ),
      )
      local(0, margin, () => {
        lobby()
        if (state === 'home') speaker(359, 37)
      })
      return
    }
    c.save()
    c.translate(0, 60)
    c.scale(1, boardScale)
    c.translate(0, -boardTop)
    ground()
    c.beginPath()
    c.rect(0, boardTop, 396, boardHeight)
    c.clip()
    if (drag && !guide) placement()
    if (state === 'ready' && !drag && !guide) {
      for (const p of pets) {
        const pulse = (ui * 0.6 + p.i * 0.23) % 1
        c.globalAlpha = 0.68 * (1 - pulse)
        oval(
          X(p.i),
          Y(p.j) + 10,
          20 + pulse * 15,
          13 + pulse * 9,
          null,
          3,
          '#ffffce',
        )
      }
      c.globalAlpha = 1
    }
    for (const e of eggs) egg(e)
    for (const f of foes) enemy(f)
    for (const p of pets) if (p !== drag?.p) unit(p)
    if (drag && !guide)
      for (const q of pets) {
        if (q === drag.p || q.l !== drag.p.l || q.l === 5) continue
        const x = X(q.i) + 15,
          y = Y(q.j) - 13
        oval(x, y, 8, 8, '#ffce37', 1.7, '#673c21')
        line([x - 3, y, x + 3, y], null, 2.5, '#673c21')
        line([x, y - 3, x, y + 3], null, 2.5, '#673c21')
      }
    effects()
    if (guide && !modal && guide < 3) guidePath()
    if (drag) lifted()
    c.restore()
    hud()
    if (guide && !modal) guidePanel()
    if (modal) local(0, margin, popup)
  }
  function speaker(x, y) {
    local(x, y, () => {
      const push = press?.key === 'sound' && press.inside
      oval(0, 3, 20, 20, '#102835')
      if (push) c.translate(0, 3)
      oval(0, 0, 20, 20, grad(-20, 40, '#558da3', '#1c455a'), 1.8, '#102835')
      oval(0, -1, 17, 16, null, 1, '#86bbcd')
      line([-11, -4, -7, -4, -1, -10, -1, 10, -7, 4, -11, 4], white)
      if (muted) {
        for (const sign of [-1, 1])
          line([4, sign * 4, 11, -sign * 4], null, 2.5, '#ffb599')
      } else
        for (const r of [6, 11]) {
          c.beginPath()
          c.arc(0, 0, r, -0.83, 0.83)
          paint(null, 2, white)
        }
    })
  }
  function hud() {
    box(0, 60, 396, 10, 0, grad(60, 10, '#24392166', '#24392100'))
    box(0, 0, 396, 60, 0, grad(0, 60, '#296176', '#142f40'))
    box(0, 56, 396, 4, 0, grad(56, 4, '#ffe29a', '#cb8844'))
    label(index + 1 + ' · ' + level.name, 65, 17, 17, '#fff2c6', 3, '#102a3d')
    for (let i = 0; i < 6; i++) {
      const x = 20 + i * 18
      label('♥', x, 41, 19, i < hp ? '#b62f44' : '#375566', 2, '#081f30')
      if (i < hp) {
        label('♥', x, 39, 18, '#ff6970')
        oval(x - 3, 36, 1.6, 1, '#ffdbaf')
      }
    }
    label('第 ' + wave + '/' + level.waves + ' 波', 166, 18, 15)
    label('击退 ' + kills, 243, 18, 14, '#ffdc87')
    const span = 142 / level.waves
    for (let i = 0; i < level.waves; i++) {
      const x = 132 + i * span
      box(x, 35, span - 4, 10, 4, '#0f283b', 1, '#427289')
      const fill = Math.min(
        1,
        Math.max(0, wave - 1 + (spawned - foes.length) / count() - i),
      )
      if (fill)
        box(
          x,
          35,
          (span - 4) * fill,
          10,
          Math.min(4, 10 * fill),
          grad(35, 10, '#fff39e', '#ef9526'),
        )
    }
    speaker(307, 27)
    button(338, 6, 43, 39, 'Ⅱ', 'pause')
    local(0, height - 72, () => {
      box(0, 0, 396, 72, 0, grad(0, 72, '#285668', '#132d42'))
      box(0, 0, 396, 4, 0, grad(0, 4, '#ffebac', '#aa6536'))
      label(
        drag
          ? types[drag.p.kind].name +
              ' · ' +
              types[drag.p.kind].skill.split(' · ')[0]
          : ui < until
            ? msg
            : '同级合成 · 异级换位',
        113,
        25,
        16,
        '#ffdf86',
      )
      label(
        drag
          ? types[drag.p.kind].skill.split(' · ')[1]
          : trait
            ? trait === 'fire'
              ? '烈焰 · 伤害 +50%'
              : '疾风 · 转速 +60%'
            : '靠近彩蛋，破壳得伙伴',
        113,
        49,
        14,
        '#c5e8e3',
      )
      button(
        229,
        10,
        153,
        48,
        state === 'ready'
          ? '开始守岛'
          : clock > 0
            ? '召唤 ' + Math.ceil(clock) + ' 秒'
            : '召唤伙伴',
        'action',
        clock > 0,
      )
    })
    if (damageUntil > ui && !modal) {
      c.globalAlpha = (damageUntil - ui) / 0.45
      box(2, 2, 392, height - 4, 5, null, 6, '#ff5241')
      c.globalAlpha = 1
    }
  }
  function popup() {
    box(0, -margin, 396, height, 0, 'rgba(7,25,42,.70)')
    box(26, 195, 344, 304, 26, '#102233', 4)
    box(
      26,
      187,
      344,
      304,
      26,
      grad(187, 304, '#fff9df', '#f2d098'),
      4,
      '#613f36',
    )
    box(33, 194, 330, 290, 20, null, 2, '#fffbdd')
    box(81, 198, 234, 52, 20, grad(198, 52, '#316376', '#173346'), 3, '#dc9f53')
    label(modal.title, 198, 224, 23, '#fff5d7')
    spark(103, 224, 9, '#ffdb72')
    spark(293, 224, 9, '#ffdb72')
    modal.lines.forEach((str, i) =>
      label(str, 198, modal.lines.length === 1 ? 308 : 274 + i * 24, 15, ink),
    )
    modal.choices.forEach(([str], i) => {
      if (state === 'pause' && i > 0)
        button(i === 1 ? 72 : 205, 428, 119, 44, str, i)
      else button(72, 370 + i * 58, 252, 44, str, i)
    })
  }
  function button(x, y, w, h, str, key, disabled = false) {
    const pushed = press?.key === key && press.inside
    const cool =
      key === 1 ||
      key === 2 ||
      key === 'map' ||
      key === 'home' ||
      key === 'pause' ||
      disabled
    box(x - 2, y + 2, w + 4, h + 6, 16, '#0c2534')
    box(x, y + 5, w, h, 15, cool ? '#26647a' : '#b55822', 2.5, '#152b38')
    if (pushed) y += 4
    box(
      x,
      y,
      w,
      h,
      15,
      grad(y, h, cool ? '#77cdd3' : '#fff195', cool ? '#41869f' : '#ffab2b'),
      2.5,
      '#182f3c',
    )
    box(x + 3, y + 3, w - 6, h - 6, 12, null, 1.6, cool ? '#a6e3e3' : '#fff5ae')
    box(x + 11, y + 5, w - 22, 4, 2, '#ffffff66')
    label(
      str,
      x + w / 2,
      y + h / 2 + 1,
      key === 'action' ? 21 : 18,
      cool ? white : '#633212',
      cool ? 3 : 0,
      '#24506a',
    )
    if (disabled) {
      box(x + 17, y + h - 12, w - 34, 5, 2, '#1c4657')
      const length = (w - 34) * (1 - clock / 8)
      if (length > 1) box(x + 17, y + h - 12, length, 5, 2, '#fff38a')
    } else if (key === 'action') {
      spark(x + 16, y + 15, 5 + Math.sin(ui * 5) * 2, white)
      spark(x + w - 15, y + h - 14, 5 - Math.sin(ui * 5) * 2, white)
    }
  }

  function lobby() {
    const sea = '#226e86',
      dark = '#224b50',
      cream = '#fff8da'
    const swaying = Math.sin(ui * 1.7)
    function cloud(x, y, s, opacity = 1) {
      c.save()
      c.globalAlpha = opacity
      c.translate(x, y)
      c.scale(s, s)
      oval(0, 7, 47, 13, '#ffffff')
      oval(-22, -1, 20, 19, '#ffffff')
      oval(5, -11, 27, 26, '#ffffff')
      oval(30, 0, 20, 17, '#ffffff')
      oval(0, 13, 45, 6, '#d9f1ed')
      c.restore()
    }
    function star(x, y, r, fill, border = '#b7762c') {
      const points = []
      for (let n = 0; n < 10; n++) {
        const a = -Math.PI / 2 + (n * Math.PI) / 5
        const radius = n % 2 ? r * 0.47 : r
        points.push(x + Math.cos(a) * radius, y + Math.sin(a) * radius)
      }
      line(points, fill, 1.4, border)
    }
    function bush(x, y, s, top = '#9bdc78') {
      local(x, y, () => {
        c.scale(s, s)
        oval(0, 9, 21, 7, '#256c5840')
        oval(-12, 0, 15, 16, '#3c9663')
        oval(11, -2, 16, 18, '#3c9663')
        oval(-1, -11, 18, 19, top)
        oval(-8, -17, 10, 4, '#d0ec97')
        line([-10, 5, -4, 0, 1, 4, 7, -3], null, 1.1, '#4f9b62')
      })
    }
    function flower(x, y, r) {
      for (let n = 0; n < 5; n++) {
        const a = (n * tau) / 5
        oval(
          x + Math.cos(a) * r,
          y + Math.sin(a) * r,
          r * 0.8,
          r * 0.8,
          '#fff6cc',
        )
      }
      oval(x, y, r * 0.65, r * 0.65, '#ffc044')
    }
    function castle(x, y, s) {
      local(x, y, () => {
        c.scale(s, s)
        oval(0, 47, 43, 9, '#2f6c5833')
        box(-29, -1, 58, 46, 5, grad(0, 46, '#ffedbc', '#dfb775'), 2, '#7b8559')
        for (let side of [-1, 1]) {
          box(
            side * 29 - 10,
            -13,
            20,
            61,
            4,
            grad(-13, 61, '#fff5ce', '#e3c183'),
            2,
            '#7b8559',
          )
          line(
            [side * 29 - 16, -11, side * 29, -35, side * 29 + 16, -11],
            '#d97959',
            2,
            '#885c4b',
          )
          line(
            [side * 29 - 10, -13, side * 29, -29, side * 29 + 10, -13],
            '#f4aa70',
          )
          box(side * 29 - 3, 4, 6, 13, 3, '#599ba1')
          line([side * 29 - 6, 31, side * 29 + 2, 31], null, 1.4, '#b69d73')
        }
        box(-12, 21, 24, 26, 12, '#9b704d')
        box(-9, 24, 18, 23, 9, '#725a44')
        line([-26, 7, 26, 7], null, 3, '#fff8df')
        line([0, -25, 0, -58], null, 2, '#6b7755')
        line(
          [1, -58, 22, -53 + swaying * 2, 16, -44, 1, -46],
          '#ffd25b',
          1.3,
          '#b98a46',
        )
        star(9, -51, 3, '#fff7ca', '#fff7ca')
        for (let a of [-21, 0, 21]) box(a - 3, -1, 6, 9, 1, '#fff3c8')
      })
    }
    function hero(x, y) {
      local(x, y + swaying * 2, () => {
        oval(0, 93, 66, 13, '#326b4e42')
        // The curled, cream-tipped tail gives the little guardian its silhouette.
        c.beginPath()
        c.moveTo(25, 56)
        c.bezierCurveTo(96, 83, 110, 21, 78, -1)
        c.bezierCurveTo(89, 41, 47, 22, 31, 37)
        c.closePath()
        paint(grad(0, 82, '#ffc15c', '#e47638'), 3, '#9c5236')
        c.beginPath()
        c.moveTo(78, -1)
        c.bezierCurveTo(101, 11, 105, 40, 87, 56)
        c.lineTo(77, 48)
        c.lineTo(75, 55)
        c.lineTo(65, 47)
        c.bezierCurveTo(83, 39, 89, 22, 78, -1)
        paint(grad(1, 55, '#fffcdf', '#f3d6a8'))
        // A short teal cape and little boots make the fox read as a hero.
        line(
          [-26, 17, -46, 69, -16, 59, 3, 69, 28, 56, 19, 18],
          '#246c79',
          3,
          '#245564',
        )
        line([-24, 22, -32, 56, -12, 48], null, 3, '#4e9b9b')
        oval(-18, 80, 18, 13, '#d57b40', 2.5, '#995332')
        oval(20, 80, 18, 13, '#d57b40', 2.5, '#995332')
        oval(0, 45, 37, 44, grad(3, 83, '#ffc370', '#f29947'), 3, '#9b5634')
        oval(-1, 53, 24, 30, grad(24, 60, '#fff9da', '#f6deb5'))
        oval(-32, 42, 13, 21, '#f4a04b', 2, '#a55b36')
        oval(32, 42, 13, 21, '#f4a04b', 2, '#a55b36')
        // A broad pointed head, tall ears and a heart-shaped white muzzle.
        line(
          [-48, -25, -53, -77, -18, -48, 17, -49, 50, -78, 47, -24],
          grad(-78, 65, '#ffd481', '#ef984c'),
          3,
          '#9c5739',
        )
        line([-45, -63, -42, -31, -24, -43], '#c57253')
        line([43, -64, 39, -31, 24, -44], '#c57253')
        line([-43, -60, -40, -39, -29, -44], '#ffc5a0')
        line([41, -61, 37, -39, 29, -44], '#ffc5a0')
        c.beginPath()
        c.moveTo(-47, -33)
        c.bezierCurveTo(-68, -9, -61, 17, -41, 29)
        c.quadraticCurveTo(0, 53, 41, 29)
        c.bezierCurveTo(61, 17, 68, -9, 47, -33)
        c.bezierCurveTo(26, -55, -26, -55, -47, -33)
        paint(grad(-50, 91, '#ffcc76', '#f49b49'), 3, '#9c5739')
        c.beginPath()
        c.moveTo(-58, -3)
        c.quadraticCurveTo(-37, -4, -15, 11)
        c.quadraticCurveTo(0, -2, 15, 11)
        c.quadraticCurveTo(37, -4, 58, -3)
        c.quadraticCurveTo(53, 29, 0, 37)
        c.quadraticCurveTo(-53, 29, -58, -3)
        paint(grad(-5, 43, '#fffce5', '#f7e4bd'))
        line([-19, -42, -9, -35, 1, -43, 10, -34], null, 2.3, '#ffe4a3')
        for (let side of [-1, 1]) {
          oval(side * 25, -6, 7, 10, '#533e35')
          oval(side * 25 - 2, -10, 2.6, 3.2, '#fffdf0')
          oval(side * 25 + 2, -1, 1.4, 1.4, '#bc8f5d')
          oval(side * 39, 11, 9, 4, '#f7ad81')
          line([side * 19, -24, side * 28, -27], null, 3, '#bc753d')
        }
        line([-7, 12, 7, 12, 0, 18], '#604333')
        line([0, 18, 0, 22], null, 1.9, '#925a3c')
        c.beginPath()
        c.moveTo(-8, 23)
        c.quadraticCurveTo(0, 30, 8, 23)
        paint(null, 1.9, '#925a3c')
        line(
          [-28, 29, 0, 39, 28, 29, 22, 42, 0, 49, -22, 42],
          '#378e91',
          2,
          '#276571',
        )
        star(0, 41, 9, '#ffdb72', '#b78035')
        // A small ceremonial sword has a clear bright blade and golden guard.
        local(-49, 43, () => {
          c.rotate(-0.3)
          line(
            [-4, 17, -4, -41, 0, -54, 5, -41, 5, 17],
            '#ecffff',
            2,
            '#477981',
          )
          line([0, -46, 0, 13, 4, 13, 4, -39], '#99d9df')
          box(-12, 11, 25, 7, 3, '#ffd36b', 2, '#a67737')
          box(-3, 19, 7, 17, 2, '#975f42', 1.6, '#6a543f')
          oval(1, 38, 5, 4, '#ffdc79', 1.6, '#a67737')
        })
      })
    }
    c.save()
    box(0, 0, 396, 704, 0, grad(0, 704, '#8ad8e4', '#e5f3d5'))
    // Distant island silhouettes, drifting clouds and quiet ocean glints.
    oval(318, 110, 55, 55, '#fff8c469')
    oval(318, 110, 37, 37, '#fff8c48c')
    cloud(37 + Math.sin(ui * 0.17) * 9, 73, 1.1, 0.64)
    cloud(349 - Math.sin(ui * 0.13) * 8, 213, 1.2, 0.73)
    cloud(117, 234, 0.6, 0.44)
    if (state === 'home') {
      box(0, 338, 396, 366, 0, grad(338, 366, '#63c5ce', '#2b879b'))
      line(
        [-25, 341, 22, 305, 66, 339, 111, 318, 148, 350, -25, 361],
        '#7dbdb1',
      )
      line([263, 353, 304, 308, 342, 331, 380, 296, 421, 353], '#76b6ad')
      for (let n = 0; n < 8; n++) {
        const x = (n * 79 + 19) % 396
        const y = 363 + n * 40
        oval(x + Math.sin(ui * 0.8 + n) * 4, y, 17 + n * 2, 1.4, '#d2f4df70')
        oval(x + 30, y + 7, 8, 1, '#d2f4df45')
      }
      // An actual floating land mass: teal water, warm rock, turf, then details.
      oval(199, 462, 155, 33, '#23778a45')
      c.beginPath()
      c.moveTo(38, 386)
      c.bezierCurveTo(50, 456, 114, 470, 159, 475)
      c.lineTo(185, 493)
      c.lineTo(218, 477)
      c.bezierCurveTo(284, 479, 339, 442, 357, 389)
      c.closePath()
      paint(grad(385, 108, '#cb9b61', '#8e8060'), 2, '#5d8d70')
      line([84, 420, 105, 451, 126, 456, 118, 427], '#e4b878')
      line([251, 431, 246, 465, 276, 453, 288, 425], '#ad8c5e')
      line([171, 448, 187, 481, 199, 464, 211, 449], '#b88b60')
      oval(198, 387, 163, 61, '#5a9e64')
      oval(
        198,
        381,
        163,
        59,
        grad(322, 118, '#c8ed91', '#82c86d'),
        2,
        '#6ba66b',
      )
      oval(195, 369, 140, 41, '#b7e789')
      // Winding path leads back to a little castle, behind the guardian.
      line(
        [271, 343, 287, 369, 266, 396, 216, 415, 163, 427, 144, 438],
        null,
        22,
        '#a4be73',
      )
      line(
        [271, 343, 287, 369, 266, 396, 216, 415, 163, 427, 144, 438],
        null,
        17,
        '#f4dc9c',
      )
      castle(280, 299, 0.72)
      bush(56, 365, 0.9)
      bush(329, 377, 0.77)
      bush(309, 409, 0.62)
      bush(87, 415, 0.65)
      for (let [x, y, r] of [
        [66, 387, 2.6],
        [98, 363, 2],
        [296, 393, 2.4],
        [272, 426, 2],
        [124, 443, 2.7],
      ])
        flower(x, y, r)
      hero(188, 320)
      // Title lettering uses a deep extrusion and two warm highlight edges.
      box(103, 24, 190, 27, 13, '#e9f8daaa', 1, '#ffffff80')
      label('合成伙伴 · 旋刃守岛', 198, 38, 12, '#437b79')
      for (let [str, y, size] of [
        ['狐 岛', 105, 64],
        ['守卫战', 169, 57],
      ]) {
        label(str, 198, y + 6, size, '#205e68', 11, '#205e68')
        label(str, 198, y, size, '#ffe07c', 8, '#a66933')
        label(
          str,
          198,
          y - 2,
          size,
          grad(y - 30, 58, '#fffde1', '#ffd36b'),
          2,
          '#fff1ae',
        )
      }
      star(66, 143, 10, '#fff3a8', '#d3a44e')
      star(330, 119, 9, '#fff3a8', '#d3a44e')
      line([64, 168, 64, 177, 59, 172, 69, 172], null, 2, '#effbd4')
      cloud(-10, 277, 0.9, 0.9)
      cloud(407, 295, 0.8, 0.87)
      label('小小伙伴，也能守住大大的家', 198, 480, 13, '#e6fff0', 3, '#367b81')
      button(
        72,
        508,
        252,
        54,
        current === 0 && !stars[0]
          ? '开始守岛'
          : '继续第 ' + (current + 1) + ' 关',
        'continue',
      )
      button(72, 581, 252, 48, '关卡地图', 'map')
      box(
        122,
        647,
        152,
        37,
        18,
        press?.key === 'tutorial' && press.inside ? '#16465d' : '#19687e',
        1.5,
        '#9bdbdd',
      )
      label('新手引导', 198, 665, 16, '#fff4cd')
      star(77, 665, 3, '#e0f5df', '#e0f5df')
      star(319, 665, 3, '#e0f5df', '#e0f5df')
    } else {
      box(0, 0, 396, 704, 0, grad(0, 704, '#c5e8d3cc', '#438f8f'))
      cloud(-15, 430, 1, 0.18)
      cloud(390, 590, 1.5, 0.14)
      label('狐岛远征', 198, 37, 28, '#fff7d7', 5, '#356f70')
      label('六座小岛，一段勇敢的旅程', 198, 72, 12, '#386d6b')
      box(303, 22, 76, 28, 13, '#ecf6d6', 1.4, '#89b89b')
      star(318, 36, 7, '#ffd969')
      label(stars.reduce((a, b) => a + b, 0) + ' / 18', 349, 36, 12, '#597c64')
      const palettes = [
        ['#d6ed9c', '#9bc66c'],
        ['#cce9b8', '#78b58c'],
        ['#ffe2a7', '#dcbb7b'],
        ['#c9e8e9', '#91beca'],
        ['#e0d5ef', '#b2a1ce'],
        ['#cde4be', '#82b6a3'],
      ]
      levels.forEach((level, k) => {
        const x = 14 + 188 * (k % 2),
          y = 102 + 174 * Math.floor(k / 2)
        const locked = k > unlocked,
          pushed = press?.key === k && press.inside
        const dy = pushed ? 3 : 0
        const recommended = k === current && !locked
        box(x, y + 5, 180, 162, 15, '#275f6570')
        box(
          x,
          y + dy,
          180,
          162,
          15,
          recommended ? '#fff1b4' : '#edf5de',
          2.4,
          recommended ? '#d7a954' : '#659b88',
        )
        box(x + 3, y + 3 + dy, 174, 156, 12, null, 1, '#fffde8')
        c.save()
        c.translate(x, y + dy)
        oval(20, 20, 12, 12, locked ? '#9eb5a8' : '#548c71')
        label(k + 1, 20, 20, 12, '#fffce2')
        label(level.name, 104, 20, 14, locked ? '#7c9385' : '#345f50')
        box(
          11,
          40,
          158,
          80,
          8,
          grad(40, 80, palettes[k][0], palettes[k][1]),
          1.3,
          '#88aa78',
        )
        c.save()
        box(12, 41, 156, 78, 7)
        c.clip()
        for (let n = 0; n < 12; n++) {
          const px = 19 + ((n * 41 + k * 17) % 142)
          const py = 48 + ((n * 23 + k * 11) % 65)
          oval(px, py, 3.5, 1.6, '#ffffff25')
        }
        // Miniature routes are the exact supplied corners, with their endpoints.
        const route = []
        for (let [i, j] of level.path) route.push(27 + i * 15.6, 48 + j * 5.7)
        line(route, null, 10, '#73995d')
        line(route, null, 7.5, '#f6dda3')
        line(route, null, 1, '#fff4c677')
        if (route.length) {
          const ax = route[0],
            ay = route[1],
            bx = route[route.length - 2],
            by = route[route.length - 1]
          oval(ax, ay, 4, 4, '#84bfbc', 1.3, '#397f80')
          box(bx - 5, by - 7, 10, 10, 2, '#fff0bc', 1, '#a28b5b')
          line(
            [bx - 7, by - 7, bx, by - 14, bx + 7, by - 7],
            '#dc9573',
            1,
            '#a5765a',
          )
          box(bx - 1.5, by - 2, 3, 5, 1, '#9a835c')
        }
        for (let n = 0; n < 4; n++) {
          const px = [20, 154, 21, 155][n],
            py = [49, 50, 111, 111][n]
          oval(px, py + 2, 7, 3, '#588c5b38')
          oval(px, py - 3, 6, 6, k === 4 ? '#c89bc5' : '#5ea16b')
          oval(px - 1, py - 5, 3, 2, k === 4 ? '#e8c4db' : '#94c782')
        }
        if (locked) box(11, 40, 158, 80, 8, '#c8d5ce80')
        c.restore()
        if (locked) {
          c.beginPath()
          c.arc(38, 137, 4.5, Math.PI, 0)
          paint(null, 2, '#92a596')
          box(31, 137, 14, 11, 3, '#92a596')
          oval(38, 141, 1.4, 1.4, '#edf4df')
          label('待解锁', 68, 141, 11, '#8a9d8d')
        } else {
          for (let s = 0; s < 3; s++)
            star(
              23 + s * 22,
              141,
              8,
              s < stars[k] ? '#ffd367' : '#d3ddba',
              s < stars[k] ? '#b98a3b' : '#afbf98',
            )
        }
        box(101, 130, 67, 22, 10, locked ? '#d9e3d1' : '#e2eac4')
        label(level.difficulty, 134.5, 141, 10, locked ? '#91a18c' : '#6b8156')
        box(122, 99, 41, 16, 6, '#38694caa')
        label(level.waves + ' 波', 142, 107, 9, '#fff9dc')
        c.restore()
      })
      button(108, 638, 180, 44, '返回首页', 'home')
      if (ui < until && msg) {
        box(61, 61, 274, 32, 13, '#214e55ec', 1, '#96cbb6')
        label(msg, 198, 77, 12, '#fff6d3')
      }
    }
    c.restore()
  }

  function frame() {
    const now = Date.now()
    let dt = prev ? Math.min(0.1, (now - prev) / 1000) : 0
    prev = now
    if (!modal) ui += dt
    particles = particles.filter((b) => ui - b.start < b.life)
    while (dt > 0 && state === 'play' && !guide) {
      step(Math.min(dt, 0.016))
      dt -= 0.016
    }
    draw()
  }
  function hide() {
    audio?.stop()
    drag = null
    press = null
    prev = 0
    if (state === 'play') stop()
  }
  navigate('home')
  function resize(context, nextHeight) {
    drag = press = null
    c = context
    c.lineCap = c.lineJoin = 'round'
    height = nextHeight
    boardScale = (height - 132) / boardHeight
    margin = (height - 704) / 2
    prev = 0
  }
  function guardBack() {
    return state === 'ready' || state === 'play'
  }
  return { frame, hide, down, move, up, cancel, resize, guardBack, pause: stop }
}
if (typeof module !== 'undefined') module.exports = createGame
