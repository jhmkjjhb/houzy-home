// 首页问候：按马来西亚时间分六个时段，每个时段随机挑一句；五种语言都是人工写好的，不走自动翻译。
// 每行：[简体, 繁体, English, Bahasa Melayu, ไทย]。要加句子，照样子加一行就好。
(function () {
  const LANGS = ['zh-CN', 'zh-TW', 'en', 'ms', 'th'];
  const SLOTS = [
    { from: 5, hi: ['早上好', '早安', 'Good morning', 'Selamat pagi', 'อรุณสวัสดิ์'], say: [
      ['喝杯咖啡，开始今天的工作吧。', '喝杯咖啡，開始今天的工作吧。', 'Grab a coffee and let’s get started.', 'Minum kopi dulu, kemudian kita mula.', 'ดื่มกาแฟสักแก้ว แล้วมาเริ่มงานกัน'],
      ['新的一天，慢慢来，一件一件做好。', '新的一天，慢慢來，一件一件做好。', 'A new day. One thing at a time.', 'Hari baharu. Buat satu demi satu.', 'วันใหม่ ค่อย ๆ ทำไปทีละอย่าง'],
      ['吃过早餐了吗？吃饱才有力气。', '吃過早餐了嗎？吃飽才有力氣。', 'Had breakfast yet? You’ll need the energy.', 'Sudah sarapan? Isi tenaga dahulu.', 'ทานมื้อเช้าหรือยัง เติมพลังก่อนนะ'],
      ['路上辛苦了，先坐下来喝口水。', '路上辛苦了，先坐下來喝口水。', 'Hope the trip in was easy. Have some water first.', 'Penat dalam perjalanan? Minum air dahulu.', 'เดินทางมาเหนื่อยไหม ดื่มน้ำก่อนนะ'],
      ['今天也请多关照，我们一起加油。', '今天也請多關照，我們一起加油。', 'Glad you’re here. Let’s make it a good one.', 'Gembira anda di sini. Jom berusaha bersama.', 'ดีใจที่ได้เจอกัน วันนี้มาสู้ไปด้วยกัน'],
      ['先看看今天要处理什么，心里就有数了。', '先看看今天要處理什麼，心裡就有數了。', 'A quick look at today’s list and you’re set.', 'Lihat senarai hari ini dahulu, baru mula.', 'ดูรายการวันนี้ก่อน แล้วค่อยเริ่มงาน'],
    ] },
    { from: 9, hi: ['上午好', '上午好', 'Good morning', 'Selamat pagi', 'สวัสดีตอนเช้า'], say: [
      ['咖啡还热着，趁精神好先做最重要的事。', '咖啡還熱著，趁精神好先做最重要的事。', 'Fresh mind, fresh coffee. Start with what matters most.', 'Fikiran segar, kopi panas. Mulakan yang paling penting.', 'สมองกำลังสดชื่น เริ่มจากเรื่องสำคัญที่สุดก่อน'],
      ['状态不错，保持下去。', '狀態不錯，保持下去。', 'You’re off to a good start. Keep it going.', 'Permulaan yang baik. Teruskan.', 'เริ่มต้นได้ดี รักษาจังหวะนี้ไว้'],
      ['给客户一个微笑，今天会更顺。', '給客戶一個微笑，今天會更順。', 'A smile for your customer goes a long way.', 'Senyuman untuk pelanggan membawa hari yang baik.', 'ยิ้มให้ลูกค้าสักนิด วันนี้จะราบรื่นขึ้น'],
      ['忙的时候也别忘了喝水。', '忙的時候也別忘了喝水。', 'Busy morning? Don’t forget to drink some water.', 'Sibuk pun, jangan lupa minum air.', 'ยุ่งแค่ไหนก็อย่าลืมดื่มน้ำนะ'],
      ['有难处就说，大家一起想办法。', '有難處就說，大家一起想辦法。', 'Stuck on something? Ask, we’ll work it out together.', 'Ada masalah? Beritahu, kita cari jalan bersama.', 'ติดตรงไหนบอกได้ เราช่วยกันคิด'],
      ['把一件小事做好，就是好的开始。', '把一件小事做好，就是好的開始。', 'One small thing done well is a good start.', 'Satu perkara kecil yang siap ialah permulaan yang baik.', 'ทำเรื่องเล็ก ๆ ให้ดี ก็เป็นการเริ่มต้นที่ดี'],
    ] },
    { from: 12, hi: ['中午好', '午安', 'Good afternoon', 'Selamat tengah hari', 'สวัสดีตอนเที่ยง'], say: [
      ['先放下手上的事，歇一歇。', '先放下手上的事，歇一歇。', 'Put things down for a bit and take a break.', 'Berhenti sekejap dan berehat.', 'วางงานลงสักครู่ แล้วพักก่อน'],
      ['记得按时吃饭，别饿着。', '記得按時吃飯，別餓著。', 'Remember to take your lunch break.', 'Jangan lupa ambil masa rehat tengah hari.', 'อย่าลืมพักเที่ยงนะ'],
      ['上午辛苦了，休息一下再继续。', '上午辛苦了，休息一下再繼續。', 'Good work this morning. Rest a little, then carry on.', 'Terima kasih untuk pagi ini. Rehat dahulu, kemudian sambung.', 'เช้านี้เหนื่อยมาแล้ว พักสักหน่อยค่อยทำต่อ'],
      ['闭上眼睛歇五分钟，下午更有精神。', '閉上眼睛歇五分鐘，下午更有精神。', 'Rest your eyes for five minutes. The afternoon will thank you.', 'Pejam mata lima minit, petang nanti lebih segar.', 'หลับตาพักสักห้านาที บ่ายจะสดชื่นขึ้น'],
      ['半天过去了，你做得很好。', '半天過去了，你做得很好。', 'Halfway through the day. You’re doing well.', 'Separuh hari sudah berlalu. Syabas.', 'ผ่านไปครึ่งวันแล้ว คุณทำได้ดีมาก'],
      ['外面太阳大，出门记得带水。', '外面太陽大，出門記得帶水。', 'It’s hot out. Take some water with you.', 'Cuaca panas di luar. Bawa air bersama.', 'ข้างนอกแดดแรง ออกไปอย่าลืมพกน้ำ'],
    ] },
    { from: 14, hi: ['下午好', '下午好', 'Good afternoon', 'Selamat petang', 'สวัสดีตอนบ่าย'], say: [
      ['有点困？来杯咖啡提提神。', '有點睏？來杯咖啡提提神。', 'Feeling sleepy? Time for a coffee.', 'Mengantuk? Masa untuk secawan kopi.', 'ง่วงไหม กาแฟสักแก้วช่วยได้'],
      ['站起来动一动，肩膀放松一下。', '站起來動一動，肩膀放鬆一下。', 'Stand up, stretch, and loosen those shoulders.', 'Bangun, regangkan badan dan rehatkan bahu.', 'ลุกขึ้นยืดเส้นยืดสาย ผ่อนคลายไหล่สักหน่อย'],
      ['今天已经过了一大半，稳稳做完就好。', '今天已經過了一大半，穩穩做完就好。', 'More than halfway there. Steady does it.', 'Sudah lebih separuh hari. Teruskan dengan tenang.', 'ผ่านมาเกินครึ่งวันแล้ว ค่อย ๆ ทำให้เสร็จ'],
      ['客户还在等回复吗？一句话也很贴心。', '客戶還在等回覆嗎？一句話也很貼心。', 'Anyone waiting for a reply? Even a short one helps.', 'Ada pelanggan menunggu jawapan? Balasan ringkas pun membantu.', 'มีลูกค้ารอคำตอบอยู่ไหม ตอบสั้น ๆ ก็ช่วยได้มาก'],
      ['忙归忙，心情也要照顾好。', '忙歸忙，心情也要照顧好。', 'Busy is fine. Look after yourself too.', 'Sibuk tidak mengapa, jaga diri juga.', 'ยุ่งได้ แต่อย่าลืมดูแลใจตัวเองด้วย'],
      ['来点下午茶，剩下的慢慢做。', '來點下午茶，剩下的慢慢做。', 'A little tea break, then on with the rest.', 'Minum petang sekejap, kemudian sambung.', 'พักจิบชาสักหน่อย แล้วค่อยทำต่อ'],
    ] },
    { from: 18, hi: ['晚上好', '晚上好', 'Good evening', 'Selamat malam', 'สวัสดีตอนเย็น'], say: [
      ['今天辛苦了，谢谢你。', '今天辛苦了，謝謝你。', 'Thank you for your hard work today.', 'Terima kasih atas usaha anda hari ini.', 'วันนี้เหนื่อยหน่อยนะ ขอบคุณมาก'],
      ['不急的事，明天再做也可以。', '不急的事，明天再做也可以。', 'If it isn’t urgent, it can wait until tomorrow.', 'Kalau tidak segera, esok pun boleh.', 'ถ้าไม่ด่วน พรุ่งนี้ค่อยทำก็ได้'],
      ['还在忙？记得先吃点东西。', '還在忙？記得先吃點東西。', 'Still busy? Remember to eat something first.', 'Masih sibuk? Jangan lupa makan dahulu.', 'ยังยุ่งอยู่ไหม อย่าลืมทานอะไรก่อนนะ'],
      ['收个尾，早点回家陪家人。', '收個尾，早點回家陪家人。', 'Wrap things up and head home to your family.', 'Kemaskan kerja dan pulang kepada keluarga.', 'เก็บงานให้เรียบร้อย แล้วกลับบ้านไปหาครอบครัว'],
      ['回家路上注意安全。', '回家路上注意安全。', 'Get home safely.', 'Hati-hati dalam perjalanan pulang.', 'เดินทางกลับบ้านปลอดภัยนะ'],
      ['今天做完的每一件事都算数。', '今天做完的每一件事都算數。', 'Everything you finished today counts.', 'Setiap kerja yang siap hari ini bermakna.', 'ทุกอย่างที่ทำเสร็จวันนี้มีความหมาย'],
    ] },
    { from: 22, hi: ['夜深了', '夜深了', 'It’s getting late', 'Sudah lewat malam', 'ดึกแล้วนะ'], say: [
      ['还没休息？别太累了。', '還沒休息？別太累了。', 'Still up? Don’t push yourself too hard.', 'Belum berehat? Jangan terlalu penat.', 'ยังไม่พักเหรอ อย่าหักโหมนะ'],
      ['早点睡，明天再继续。', '早點睡，明天再繼續。', 'Get some sleep and pick it up tomorrow.', 'Tidur awal, sambung esok.', 'รีบเข้านอน พรุ่งนี้ค่อยทำต่อ'],
      ['工作可以等，身体最要紧。', '工作可以等，身體最要緊。', 'Work can wait. Your health comes first.', 'Kerja boleh tunggu, kesihatan lebih penting.', 'งานรอได้ สุขภาพสำคัญที่สุด'],
      ['喝杯温水，放松一下。', '喝杯溫水，放鬆一下。', 'Have some warm water and unwind.', 'Minum air suam dan bertenang.', 'ดื่มน้ำอุ่นสักแก้ว แล้วผ่อนคลาย'],
      ['这么晚还在，辛苦你了。', '這麼晚還在，辛苦你了。', 'Thank you for being here at this hour.', 'Terima kasih kerana masih di sini selewat ini.', 'ดึกแล้วยังอยู่ ขอบคุณที่เหนื่อยนะ'],
      ['把手机放下，好好睡一觉。', '把手機放下，好好睡一覺。', 'Put the phone down and sleep well.', 'Letakkan telefon dan tidur lena.', 'วางมือถือลง แล้วหลับให้สบาย'],
    ] },
  ];
  const LAST = 'houzy-greet-last';
  let picked = null; // 同一时段内不换句子，免得数据刷新时一直跳

  function pick(now) {
    const my = new Date(now + 8 * 3600e3), h = my.getUTCHours();
    let s = SLOTS.length - 1; // 0–5 点算夜深
    SLOTS.forEach((x, i) => { if (h >= x.from) s = i; });
    const key = my.toISOString().slice(0, 10) + '/' + s;
    if (picked?.key === key) return picked;
    let last = ''; try { last = localStorage.getItem(LAST) || ''; } catch (e) {}
    const pool = SLOTS[s].say.map((_, i) => i).filter(i => s + '/' + i !== last); // 不和上次打开时同一句
    const i = pool[Math.floor(Math.random() * pool.length)];
    try { localStorage.setItem(LAST, s + '/' + i); } catch (e) {}
    return picked = { key, s, i };
  }

  window.StaffGreeting = {
    SLOTS,
    get(name, lang, now = Date.now()) {
      const p = pick(now), l = Math.max(0, LANGS.indexOf(lang)), hi = SLOTS[p.s].hi[l];
      return { hi: name ? hi + (l < 2 ? '，' : l === 4 ? ' ' : ', ') + name : hi, say: SLOTS[p.s].say[p.i][l] };
    },
  };
})();
