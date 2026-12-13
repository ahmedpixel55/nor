/* ==========================================================
   إعدادات الدعوة: غيّر من هنا
   ========================================================== */
var CONFIG = {
  // ميعاد الحفل للعد التنازلي (بتوقيت القاهرة +02:00)
  eventTime: '2026-12-18T18:00:00+02:00',

  // ملف الأغنية. سيبه فاضي '' عشان يشتغل اللحن الجاهز،
  // أو حط ملف mp3 جوه فولدر assets واكتب مساره، مثال: 'assets/song.mp3'
  songFile: ' assets/song.mp3 '
};

(function () {
  /* ===== الموسيقى: لحن هادي بيتولّد جوه المتصفح (بدون ملف صوت) ===== */
  var Music = (function () {
    var ctx, master, wet, timer, suspendT, loopStart = 0, playing = false;
    var BPM = 72, beat = 60 / BPM;
    var mtof = function (m) { return 440 * Math.pow(2, (m - 69) / 12); };
    var arp = [
      [48, 55, 60, 64, 67, 64, 60, 55],
      [43, 50, 55, 59, 62, 59, 55, 50],
      [45, 52, 57, 60, 64, 60, 57, 52],
      [41, 48, 53, 57, 60, 57, 53, 48]
    ];
    var pads = [[55, 60, 64], [50, 55, 59], [52, 57, 60], [48, 53, 57]];
    var melody = [
      [[76, 0, 2], [79, 2, 1], [76, 3, 1]],
      [[74, 0, 2], [71, 2, 2]],
      [[72, 0, 1.5], [76, 1.5, .5], [81, 2, 2]],
      [[77, 0, 2], [76, 2, 1], [72, 3, 1]],
      [[79, 0, 2], [76, 2, 2]],
      [[74, 0, 1], [79, 1, 1], [79, 2, 2]],
      [[76, 0, 2], [72, 2, 1], [69, 3, 1]],
      [[72, 0, 1], [77, 1, 1], [76, 2, 2]]
    ];

    function reverb() {
      var len = Math.floor(ctx.sampleRate * 2.8), buf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (var c = 0; c < 2; c++) {
        var d = buf.getChannelData(c);
        for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
      }
      var conv = ctx.createConvolver();
      conv.buffer = buf;
      return conv;
    }
    function note(t, midi, dur, vol) {
      var o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), g2 = ctx.createGain();
      o.type = 'triangle'; o2.type = 'sine';
      o.frequency.value = mtof(midi); o2.frequency.value = mtof(midi) * 2;
      g2.gain.value = .25;
      o.connect(g); o2.connect(g2); g2.connect(g);
      g.gain.setValueAtTime(.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + .015);
      g.gain.exponentialRampToValueAtTime(.0001, t + dur);
      g.connect(master); g.connect(wet);
      o.start(t); o2.start(t); o.stop(t + dur + .05); o2.stop(t + dur + .05);
    }
    function pad(t, midis, dur, vol) {
      midis.forEach(function (m) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = mtof(m);
        g.gain.setValueAtTime(.0001, t);
        g.gain.linearRampToValueAtTime(vol, t + dur * .35);
        g.gain.linearRampToValueAtTime(.0001, t + dur);
        o.connect(g); g.connect(master); g.connect(wet);
        o.start(t); o.stop(t + dur + .05);
      });
    }
    function scheduleLoop() {
      var bar = beat * 4;
      for (var b = 0; b < 8; b++) {
        var t0 = loopStart + b * bar, c = b % 4;
        pad(t0, pads[c], bar + .4, .035);
        arp[c].forEach(function (m, i) { note(t0 + i * beat / 2, m, beat * 1.6, i === 0 ? .16 : .10); });
        melody[b].forEach(function (n) { note(t0 + n[1] * beat, n[0], n[2] * beat * 1.2 + .4, .13); });
      }
      loopStart += bar * 8;
    }
    function pump() { while (loopStart < ctx.currentTime + 40) scheduleLoop(); }

    function play() {
      if (!ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return Promise.resolve(false);
        ctx = new AC();
        master = ctx.createGain(); master.gain.value = 0;
        var comp = ctx.createDynamicsCompressor();
        master.connect(comp); comp.connect(ctx.destination);
        wet = ctx.createGain(); wet.gain.value = .5;
        var conv = reverb(); wet.connect(conv); conv.connect(master);
        loopStart = ctx.currentTime + .15;
        pump();
        timer = setInterval(pump, 4000);
      }
      clearTimeout(suspendT);
      playing = true;
      return ctx.resume().then(function () {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setTargetAtTime(.9, ctx.currentTime, .4);
        return true;
      }).catch(function () { playing = false; return false; });
    }
    function pause() {
      if (!ctx) return;
      playing = false;
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(0, ctx.currentTime, .12);
      suspendT = setTimeout(function () { if (!playing) ctx.suspend(); }, 500);
    }
    document.addEventListener('visibilitychange', function () {
      if (!ctx || !playing) return;
      if (document.hidden) ctx.suspend(); else ctx.resume();
    });
    return { play: play, pause: pause, isPlaying: function () { return playing; } };
  })();

  /* ===== المشغّل: لو فيه ملف أغنية بيشغّله، وإلا بيشغّل اللحن الجاهز ===== */
  var Player = (function () {
    var audio = null, usingFile = false, failed = false;
    function play() {
      if (CONFIG.songFile && !failed) {
        if (!audio) { audio = new Audio(CONFIG.songFile); audio.loop = true; }
        var p = audio.play();
        return p.then(function () { usingFile = true; return true; })
                .catch(function () { failed = true; usingFile = false; return Music.play(); });
      }
      return Music.play();
    }
    function pause() { if (usingFile) audio.pause(); else Music.pause(); }
    function isPlaying() { return usingFile ? !audio.paused : Music.isPlaying(); }
    return { play: play, pause: pause, isPlaying: isPlaying };
  })();

  /* ===== الغلاف وزرار الموسيقى ===== */
  var app = document.getElementById('app');
  var cover = document.getElementById('cover');
  var openBtn = document.getElementById('open');
  var musicBtn = document.getElementById('music');

  function syncMusicUI() {
    var on = Player.isPlaying();
    musicBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    musicBtn.setAttribute('aria-label', on ? 'إيقاف الموسيقى' : 'تشغيل الموسيقى');
  }
  openBtn.addEventListener('click', function () {
    Player.play().then(syncMusicUI);
    syncMusicUI();
    cover.classList.add('is-open');
    app.classList.add('go');
    setTimeout(function () { cover.hidden = true; }, 950);
  });
  musicBtn.addEventListener('click', function () {
    if (Player.isPlaying()) { Player.pause(); syncMusicUI(); }
    else { Player.play().then(syncMusicUI); syncMusicUI(); }
  });
  try { openBtn.focus({ preventScroll: true }); } catch (e) {}

  /* ===== العد التنازلي: 18 ديسمبر 2026 الساعة 6 مساءً بتوقيت القاهرة ===== */
  var target = new Date(CONFIG.eventTime).getTime();
  var el = {
    d: document.getElementById('cd-d'), h: document.getElementById('cd-h'),
    m: document.getElementById('cd-m'), s: document.getElementById('cd-s'),
    label: document.getElementById('cd-label'), cells: document.getElementById('cd-cells')
  };
  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function tick() {
    var diff = target - Date.now();
    if (diff <= 0) {
      el.label.textContent = 'ألف مبروك لأحمد ونور';
      el.cells.hidden = true;
      return false;
    }
    var s = Math.floor(diff / 1000);
    el.d.textContent = Math.floor(s / 86400);
    el.h.textContent = pad2(Math.floor(s % 86400 / 3600));
    el.m.textContent = pad2(Math.floor(s % 3600 / 60));
    el.s.textContent = pad2(s % 60);
    return true;
  }
  if (tick()) {
    var iv = setInterval(function () { if (!tick()) clearInterval(iv); }, 1000);
  }
})();
