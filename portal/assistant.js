'use strict';
// 后台右下角的小猫助手（2026-12-25）：问系统怎么用；觉得不好用的地方整理成修改单。
// 名字叫合小满（英文 Manny；2026-12-28 起，之前叫合宝），图在 portal/img/cat/，照老板的蓝猫做的。每天第一次打开后台提醒还有什么没做（只算笔数，用现有接口，按各人权限）；拍的手写单可以直接交给「AI 开单」。
// 回答来自云端函数 houzy-assistant（只有系统说明书、产品资料和零售价，看不到订单、客户和成本）；修改单和建议存在数据库 system_requests。
(function () {
  const BASE = 'https://csabbxiijzghooppayae.supabase.co', KEY = 'sb_publishable__9KY2RRSxb1excfVxBTH_Q_5HtFWxmH';
  const saved = () => { try { return JSON.parse(localStorage.getItem('sb-csabbxiijzghooppayae-auth-token')); } catch { return null; } };
  if (window.top !== window || window.HouzyAssistant || !saved()?.user?.id) return;   // 没登录、被别的页面嵌着：不出现
  const T = {
    'zh-CN': { do: ['份整装合同等你审批', '份你提交的整装合同被退回', '笔请款等你批准', '笔退款 / 工资 / 补批等你批准', '笔收款要查银行到账', '笔现金收款等你核对', '个工地问题等你确认', '个延误 / 停工等你确认', '笔收款财务对账有问题', '张订单已过期限', '笔你的请款被退回', '张订单还是草稿，没提交', '张订单已付款，还没开始生产', '件工作日历上的事没做', '个工地今天还没写日志', '个工地问题还没处理', '批材料今天到或已经迟到', '件整装的事要跟进（下单、签名、到货）', '份项目交接等你确认', '件我跟的材料要处理（下单、催货）'], todo: '还没做的事', left: '还有 {} 件事没做', see: '看看', later: '知道了', clear: '✓ 现在没有要你处理的事', part: '有些资料没读到，可能还有别的。', order: '用照片开单', mic: '用说的', stop: '说完了', hear: '正在听… 说完点红色方块', heard: '正在写成文字…', nomic: '用不了麦克风。请在手机设置里允许麦克风，或直接打字。', pic: '拍照或选图片', cam: '拍照', album: '从相册选', nopic: '这张图片打不开，请换一张。', look: '请看这张照片', unpic: '拿掉照片', name: '合小满', open: '打开合小满（小猫助手）', close: '关闭', hello: '你好，我是合小满，可以帮你：\n1. 系统怎么用\n2. 公司有什么产品、怎么介绍、客户适合哪一款\n3. 系统哪里不好用，或者对产品、服务有建议，我帮你写好交给老板', ph: '问合小满…', send: '发送', wait: '合小满在想…', chat: '聊天', list: '建议 / 修改', fresh: '新对话', card: '系统修改草稿', idea: '建议草稿', kinds: ['系统修改', '建议'], wanted: '希望', same: '已经有人提过同一件事，提交后会加进那一条。', submit: '提交', drop: '不提交', sent: '已提交。老板看过后会处理，结果在「建议 / 修改」里看。', none: '还没有建议或修改。', tip: '不用写客户姓名和电话，也不要拍证件。答案可能有错，收款、合同、报价请再确认一次。', login: '登录已过期，请刷新页面重新登录。', net: '网络不通，请再试一次。', reply: '给员工的回复', save: '保存', ok: '已保存', by: '提出人', people: '{} 人提过', st: { new: '待处理', doing: '处理中', done: '已完成', rejected: '不采纳' }, say: '老板回复' },
    'zh-TW': { do: ['份整裝合約等你審批', '份你提交的整裝合約被退回', '筆請款等你批准', '筆退款 / 工資 / 補批等你批准', '筆收款要查銀行到帳', '筆現金收款等你核對', '個工地問題等你確認', '個延誤 / 停工等你確認', '筆收款財務對帳有問題', '張訂單已過期限', '筆你的請款被退回', '張訂單還是草稿，沒提交', '張訂單已付款，還沒開始生產', '件工作日曆上的事沒做', '個工地今天還沒寫日誌', '個工地問題還沒處理', '批材料今天到或已經遲到', '件整裝的事要跟進（下單、簽名、到貨）', '份項目交接等你確認', '件我跟的材料要處理（下單、催貨）'], todo: '還沒做的事', left: '還有 {} 件事沒做', see: '看看', later: '知道了', clear: '✓ 現在沒有要你處理的事', part: '有些資料沒讀到，可能還有別的。', order: '用照片開單', mic: '用說的', stop: '說完了', hear: '正在聽… 說完點紅色方塊', heard: '正在寫成文字…', nomic: '用不了麥克風。請在手機設定裡允許麥克風，或直接打字。', pic: '拍照或選圖片', cam: '拍照', album: '從相簿選', nopic: '這張圖片打不開，請換一張。', look: '請看這張照片', unpic: '拿掉照片', name: '合小滿', open: '打開合小滿（小貓助手）', close: '關閉', hello: '你好，我是合小滿，可以幫你：\n1. 系統怎麼用\n2. 公司有什麼產品、怎麼介紹、客戶適合哪一款\n3. 系統哪裡不好用，或者對產品、服務有建議，我幫你寫好交給老闆', ph: '問合小滿…', send: '發送', wait: '合小滿在想…', chat: '聊天', list: '建議 / 修改', fresh: '新對話', card: '系統修改草稿', idea: '建議草稿', kinds: ['系統修改', '建議'], wanted: '希望', same: '已經有人提過同一件事，提交後會加進那一條。', submit: '提交', drop: '不提交', sent: '已提交。老闆看過後會處理，結果在「建議 / 修改」裡看。', none: '還沒有建議或修改。', tip: '不用寫客戶姓名和電話。答案可能有錯，收款、合約、報價請再確認一次。', login: '登入已過期，請重新整理頁面再登入。', net: '網路不通，請再試一次。', reply: '給員工的回覆', save: '儲存', ok: '已儲存', by: '提出人', people: '{} 人提過', st: { new: '待處理', doing: '處理中', done: '已完成', rejected: '不採納' }, say: '老闆回覆' },
    en: { do: ['renovation contracts waiting for your approval', 'of your renovation contracts sent back', 'payment requests to approve', 'refunds / wages to approve', 'payments to check at the bank', 'cash payments to verify', 'site issues to confirm', 'delays / stoppages to confirm', 'payments with a finance problem', 'orders past their deadline', 'of your payment requests sent back', 'orders still in draft', 'paid orders not yet in production', 'calendar tasks not done', 'sites without a log today', 'site issues still open', 'deliveries due today or late', 'renovation items to follow up (ordering, signing, delivery)', 'project handovers to confirm', 'materials I follow need action (order, chase)'], todo: 'Not done yet', left: '{} things not done yet', see: 'Show me', later: 'OK', clear: '✓ Nothing needs you right now', part: 'Some data could not be read, so there may be more.', order: 'Make an order from this photo', mic: 'Speak', stop: 'Done speaking', hear: 'Listening… tap the red square when done', heard: 'Writing it down…', nomic: 'The microphone is not available. Allow it in your phone settings, or type instead.', pic: 'Take or choose a photo', cam: 'Take photo', album: 'Choose from album', nopic: 'This picture cannot be opened. Try another one.', look: 'Please look at this photo', unpic: 'Remove photo', name: 'Manny', open: 'Open Manny, the cat assistant', close: 'Close', hello: 'Hi, I am Manny! I can help with:\n1. How to use this system\n2. Our products: what we have, how to present them, which one suits a customer\n3. Problems with the system, or ideas about products and service. I will write them up for the boss', ph: 'Ask…', send: 'Send', wait: 'Thinking…', chat: 'Chat', list: 'Ideas & fixes', fresh: 'New chat', card: 'Draft system fix', idea: 'Draft idea', kinds: ['System fix', 'Idea'], wanted: 'Wanted', same: 'Someone already reported this. Yours will be added to it.', submit: 'Submit', drop: 'Discard', sent: 'Submitted. The boss will review it; see the result under Ideas & fixes.', none: 'Nothing here yet.', tip: 'Leave out customer names and phone numbers. Answers can be wrong: double-check payments, contracts and quotes.', login: 'Your login has expired. Refresh the page and log in again.', net: 'No connection. Please try again.', reply: 'Reply to staff', save: 'Save', ok: 'Saved', by: 'From', people: 'Reported by {}', st: { new: 'New', doing: 'In progress', done: 'Done', rejected: 'Declined' }, say: 'Reply' },
    ms: { do: ['kontrak ubah suai menunggu kelulusan anda', 'kontrak anda dipulangkan', 'permohonan bayaran untuk diluluskan', 'bayaran balik / gaji untuk diluluskan', 'bayaran untuk disemak di bank', 'bayaran tunai untuk disahkan', 'isu tapak untuk disahkan', 'kelewatan untuk disahkan', 'bayaran ada masalah kewangan', 'pesanan lewat tarikh', 'permohonan bayaran anda dipulangkan', 'pesanan masih draf', 'pesanan dibayar, belum mula dibuat', 'tugas kalendar belum siap', 'tapak belum ada log hari ini', 'isu tapak belum selesai', 'bahan tiba hari ini atau lewat', 'perkara ubah suai untuk disusuli (tempahan, tandatangan, penghantaran)', 'serahan projek untuk disahkan', 'bahan yang saya susuli perlu tindakan (tempah, kejar)'], todo: 'Belum siap', left: '{} perkara belum siap', see: 'Tunjuk', later: 'OK', clear: '✓ Tiada yang perlu anda buat sekarang', part: 'Sebahagian data tidak dapat dibaca, mungkin ada lagi.', order: 'Buat pesanan dari gambar ini', mic: 'Cakap', stop: 'Selesai cakap', hear: 'Sedang mendengar… tekan petak merah bila selesai', heard: 'Sedang menulis…', nomic: 'Mikrofon tidak dapat digunakan. Benarkan dalam tetapan telefon, atau taip sahaja.', pic: 'Ambil atau pilih gambar', cam: 'Ambil gambar', album: 'Pilih dari album', nopic: 'Gambar ini tidak dapat dibuka. Cuba yang lain.', look: 'Tolong lihat gambar ini', unpic: 'Buang gambar', name: 'Manny', open: 'Buka Manny, pembantu kucing', close: 'Tutup', hello: 'Hai, saya Manny! Saya boleh bantu:\n1. Cara guna sistem ini\n2. Produk kita: apa yang ada, cara terangkan, yang mana sesuai untuk pelanggan\n3. Masalah sistem atau cadangan tentang produk dan servis. Saya tuliskan untuk bos', ph: 'Tanya…', send: 'Hantar', wait: 'Sedang berfikir…', chat: 'Sembang', list: 'Cadangan', fresh: 'Sembang baharu', card: 'Draf pembaikan sistem', idea: 'Draf cadangan', kinds: ['Pembaikan sistem', 'Cadangan'], wanted: 'Dikehendaki', same: 'Sudah ada orang melaporkan perkara ini. Laporan anda akan ditambah.', submit: 'Hantar permintaan', drop: 'Buang', sent: 'Sudah dihantar. Bos akan menyemak; lihat keputusan di Cadangan.', none: 'Belum ada cadangan.', tip: 'Jangan tulis nama dan telefon pelanggan. Jawapan mungkin silap: semak semula bayaran, kontrak dan sebut harga.', login: 'Log masuk telah tamat. Muat semula halaman dan log masuk lagi.', net: 'Tiada sambungan. Cuba lagi.', reply: 'Balasan kepada staf', save: 'Simpan', ok: 'Disimpan', by: 'Daripada', people: 'Dilaporkan oleh {}', st: { new: 'Baharu', doing: 'Sedang dibuat', done: 'Selesai', rejected: 'Tidak diterima' }, say: 'Balasan bos' },
    th: { do: ['สัญญารีโนเวทรอคุณอนุมัติ', 'สัญญาของคุณถูกส่งกลับ', 'คำขอเบิกเงินรออนุมัติ', 'คืนเงิน / ค่าแรงรออนุมัติ', 'รายการรับเงินต้องเช็คกับธนาคาร', 'เงินสดรอตรวจสอบ', 'ปัญหาหน้างานรอยืนยัน', 'งานล่าช้ารอยืนยัน', 'รายการรับเงินมีปัญหาทางบัญชี', 'ออเดอร์เกินกำหนด', 'คำขอเบิกเงินของคุณถูกส่งกลับ', 'ออเดอร์ยังเป็นร่าง', 'ออเดอร์จ่ายแล้ว ยังไม่เริ่มผลิต', 'งานในปฏิทินยังไม่เสร็จ', 'หน้างานยังไม่มีบันทึกวันนี้', 'ปัญหาหน้างานยังไม่ได้แก้', 'วัสดุถึงวันนี้หรือล่าช้า', 'งานรีโนเวทที่ต้องติดตาม (สั่งของ ลายเซ็น ส่งของ)', 'การส่งมอบโครงการรอยืนยัน', 'วัสดุที่ฉันตามต้องจัดการ (สั่ง ตามของ)'], todo: 'ยังไม่ได้ทำ', left: 'ยังมี {} เรื่องที่ยังไม่ได้ทำ', see: 'ดู', later: 'รับทราบ', clear: '✓ ตอนนี้ไม่มีเรื่องที่ต้องทำ', part: 'อ่านข้อมูลบางส่วนไม่ได้ อาจมีมากกว่านี้', order: 'เปิดออเดอร์จากรูปนี้', mic: 'พูด', stop: 'พูดเสร็จแล้ว', hear: 'กำลังฟัง… พูดเสร็จแตะสี่เหลี่ยมสีแดง', heard: 'กำลังเขียนเป็นข้อความ…', nomic: 'ใช้ไมโครโฟนไม่ได้ กรุณาอนุญาตในการตั้งค่าโทรศัพท์ หรือพิมพ์แทน', pic: 'ถ่ายหรือเลือกรูป', cam: 'ถ่ายรูป', album: 'เลือกจากอัลบั้ม', nopic: 'เปิดรูปนี้ไม่ได้ ลองรูปอื่น', look: 'ช่วยดูรูปนี้', unpic: 'เอารูปออก', name: 'Manny', open: 'เปิด Manny ผู้ช่วยแมว', close: 'ปิด', hello: 'สวัสดี ฉันชื่อ Manny ช่วยได้:\n1. วิธีใช้ระบบ\n2. สินค้าของเรา มีอะไรบ้าง แนะนำอย่างไร แบบไหนเหมาะกับลูกค้า\n3. ปัญหาของระบบ หรือข้อเสนอแนะเรื่องสินค้าและบริการ จะเขียนส่งให้เจ้านาย', ph: 'ถาม…', send: 'ส่ง', wait: 'กำลังคิด…', chat: 'แชต', list: 'ข้อเสนอแนะ', fresh: 'แชตใหม่', card: 'ร่างแก้ไขระบบ', idea: 'ร่างข้อเสนอแนะ', kinds: ['แก้ไขระบบ', 'ข้อเสนอแนะ'], wanted: 'ต้องการ', same: 'มีคนแจ้งเรื่องนี้แล้ว ของคุณจะถูกเพิ่มเข้าไป', submit: 'ส่งคำขอ', drop: 'ไม่ส่ง', sent: 'ส่งแล้ว เจ้านายจะตรวจดู ดูผลได้ที่ข้อเสนอแนะ', none: 'ยังไม่มีข้อเสนอแนะ', tip: 'ไม่ต้องใส่ชื่อและเบอร์ลูกค้า คำตอบอาจผิดได้ โปรดตรวจเรื่องการชำระเงิน สัญญา และราคาอีกครั้ง', login: 'การเข้าสู่ระบบหมดอายุ โปรดรีเฟรชแล้วเข้าสู่ระบบใหม่', net: 'เชื่อมต่อไม่ได้ ลองอีกครั้ง', reply: 'ตอบกลับพนักงาน', save: 'บันทึก', ok: 'บันทึกแล้ว', by: 'จาก', people: 'แจ้งแล้ว {} คน', st: { new: 'รอดำเนินการ', doing: 'กำลังทำ', done: 'เสร็จแล้ว', rejected: 'ไม่รับ' }, say: 'เจ้านายตอบ' },
  };
  // 每一项点了去哪里；顺序和上面各语言的 do 一样，也和云端函数的 TODO 一样
  const GO = { contract_wait: 'renovation.html', contract_back: 'renovation.html', approve: 'finance.html?tab=approve', refund_approve: 'finance.html?tab=approve', recon: 'finance.html?tab=recon', cash: 'renovation.html', issue_confirm: 'site-feed.html', delay_confirm: 'site-feed.html', recon_problem: 'renovation.html', overdue: 'staff.html?view=orders&filter=overdue', my_rejected: 'finance.html?tab=mine', draft: 'staff.html?view=orders', paid: 'staff.html?view=orders', work: 'work-calendar.html', log: 'renovation-site.html', issues: 'renovation-site.html', arriving: 'renovation-site.html', reno: 'renovation.html', handover: 'renovation.html', mat: 'renovation-site.html' };
  const lang = () => { const l = localStorage.getItem('houzy-lang') || 'zh-CN'; return T[l] ? l : 'zh-CN'; }, t = () => T[lang()];
  // 现在在哪一页哪一栏（后台、仓库用 v-xxx 分栏，财务用 #tabs）
  const page = () => { const p = document.querySelector('[id^="v-"]:not(.hidden)')?.id.slice(2) || document.querySelector('#tabs [data-tab].active')?.dataset.tab; return (location.pathname.split('/').pop() || '') + (p ? '#' + p : ''); };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; };
  const store = 'houzy-cat-' + saved().user.id;
  // 照片只留在这个页面的内存里，不存进浏览器；刷新后只剩「📷」记号
  let talk = []; try { talk = JSON.parse(sessionStorage.getItem(store)) || []; } catch { /* 没有存过 */ }
  const keep = () => { try { sessionStorage.setItem(store, JSON.stringify(talk.slice(-30).map(({ img, ...m }) => m))); } catch { /* 空间不够就不留 */ } };

  // 合小满的各种样子：只当装饰，用到哪张才下载哪张
  const pose = k => { const i = el('i', 'hzc-p ' + k); i.setAttribute('aria-hidden', 'true'); return i; };
  // 合小满说话（2026-12-28）：点它才出声。每行：声音文件、样子、简体、繁体；声音在 portal/voice/cat/，点到哪句才下载哪句
  // 录的是中文，所以只有中文界面会说；加句子 = 放一个 mp3，再加一行
  const LINES = {
    tap: [['t0', 'wave', '喵，我是合小满！', '喵，我是合小滿！'], ['t1', 'sorry', '哎呀，别挠我肚子，痒！', '哎呀，別撓我肚子，癢！'], ['t2', 'lie', '再点我，我就要睡着啦。', '再點我，我就要睡著啦。'], ['t3', 'wave', '喵！被你发现啦。', '喵！被你發現啦。'], ['t4', 'think', '让我想想，午饭吃什么好呢？', '讓我想想，午飯吃什麼好呢？'], ['t5', 'write', '尺寸量两遍，心里不打鼓。', '尺寸量兩遍，心裡不打鼓。'], ['t6', 'remind', '叮铃铃！该起来喝口水啦。', '叮鈴鈴！該起來喝口水啦。'], ['t7', 'sorry', '那个纸箱，不是我抓破的。', '那個紙箱，不是我抓破的。'], ['t8', 'lie', '我不是偷懒，我在试沙发软不软。', '我不是偷懶，我在試沙發軟不軟。'], ['t9', 'done', '又做好一件，我给你拍拍手！', '又做好一件，我給你拍拍手！'], ['t10', 'think', '这块瓷砖好凉，我可以睡这里吗？', '這塊瓷磚好涼，我可以睡這裡嗎？'], ['t11', 'listen', '你听，电钻又在唱歌啦。', '你聽，電鑽又在唱歌啦。'], ['t12', 'wave', '客户笑了，我的尾巴就翘起来啦。', '客戶笑了，我的尾巴就翹起來啦。'], ['t13', 'write', '图纸我看过啦，就是有点想踩上去。', '圖紙我看過啦，就是有點想踩上去。'], ['t14', 'remind', '眼睛酸不酸？看看窗外，我帮你守着。', '眼睛痠不痠？看看窗外，我幫你守著。'], ['t15', 'done', '你今天好厉害，小鱼干分你一半。', '你今天好厲害，小魚乾分你一半。'], ['t16', 'listen', '你说吧，我竖着耳朵听呢。', '你說吧，我豎著耳朵聽呢。']],
    // 每天第一次打开；后三句只在早上 5 点到 11 点说
    on: [['m1', 'done', '你来啦！我等你好久啦。', '你來啦！我等你好久啦。'], ['m2', 'listen', '先喝口水，我们慢慢开始。', '先喝口水，我們慢慢開始。'], ['m5', 'wave', '看到你来，我开心得想转圈圈。', '看到你來，我開心得想轉圈圈。'], ['m0', 'wave', '早安呀，今天也要加油哦！', '早安呀，今天也要加油哦！'], ['m3', 'remind', '早餐吃了吗？吃饱了才有力气哦。', '早餐吃了嗎？吃飽了才有力氣哦。'], ['m4', 'write', '新的一天，先做一件小事，热热身。', '新的一天，先做一件小事，熱熱身。']],
    // 下班时间不固定：谁要走，谁按窗口下面的「下班啦」
    off: [['e0', 'listen', '辛苦啦，早点回家休息。', '辛苦啦，早點回家休息。'], ['e1', 'wave', '路上小心，明天见，喵！', '路上小心，明天見，喵！'], ['e2', 'done', '今天的你，做得很好哦。', '今天的你，做得很好哦。'], ['e3', 'remind', '记得关灯关电脑，这里交给我。', '記得關燈關電腦，這裡交給我。'], ['e4', 'listen', '早点回家，好好吃一顿饭。', '早點回家，好好吃一頓飯。'], ['e5', 'wave', '明天见哦，我会想你的。', '明天見哦，我會想你的。']],
  };
  const css = el('style');
  css.textContent = `.hzc,.hzc *{box-sizing:border-box}
.hzc-cat{position:fixed;right:16px;bottom:16px;z-index:34;width:56px;height:56px;min-height:0;margin:0;padding:0;border:1px solid #b08d57;border-radius:50%;background:#fffdf8;cursor:grab;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;box-shadow:0 4px 14px rgba(25,61,48,.18)}
.hzc-cat.drag{cursor:grabbing;box-shadow:0 10px 26px rgba(25,61,48,.32)}
.hzc-p{display:block;flex:none;width:76px;height:76px;background:center bottom/contain no-repeat;pointer-events:none}
.hzc-p.head{background-image:url(/portal/img/cat/head.webp?v=1)}.hzc-p.wave{background-image:url(/portal/img/cat/wave.webp?v=1)}.hzc-p.think{background-image:url(/portal/img/cat/think.webp?v=1)}.hzc-p.listen{background-image:url(/portal/img/cat/listen.webp?v=1)}.hzc-p.write{background-image:url(/portal/img/cat/write.webp?v=1)}.hzc-p.remind{background-image:url(/portal/img/cat/remind.webp?v=1)}.hzc-p.done{background-image:url(/portal/img/cat/done.webp?v=1)}.hzc-p.sorry{background-image:url(/portal/img/cat/sorry.webp?v=1)}.hzc-p.lie{background-image:url(/portal/img/cat/lie.webp?v=1)}
.hzc-cat .hzc-p{width:100%;height:100%;border-radius:50%}.hzc-top .hzc-p{width:34px;height:34px;margin-right:6px}
.hzc-top b{white-space:nowrap;overflow:hidden}.hzc-box .hzc-face{width:44px;padding:0;margin-left:-8px;display:flex;align-items:center;justify-content:center}.hzc-top .hzc-face .hzc-p{margin:0}
.hzc-lay{position:relative;height:0;flex:none;z-index:1}
.hzc-box .hzc-line{position:absolute;top:8px;left:10px;right:10px;display:flex;gap:10px;align-items:center;width:auto;min-height:92px;padding:8px 14px 8px 10px;border:1px solid #cbb78f;border-radius:14px;background:#fffdf8;color:#24312b;font-size:16px;line-height:1.45;text-align:left;white-space:normal;box-shadow:0 8px 24px rgba(25,61,48,.2)}.hzc-box .hzc-line[hidden]{display:none}.hzc-line span{flex:1;min-width:0}
.hzc-hop{animation:hzc-hop .55s cubic-bezier(.3,1.5,.5,1);transform-origin:center bottom}@keyframes hzc-hop{20%{transform:scale(1.09,.88)}50%{transform:scale(.95,1.07) translateY(-9px)}78%{transform:scale(1.04,.96)}}@media(prefers-reduced-motion:reduce){.hzc-hop{animation:none}}
.hzc-say{display:flex;gap:6px;align-items:flex-end}.hzc-say .hzc-msg{flex:0 1 auto;max-width:none;min-width:0}
.hzc-head{display:flex;gap:10px;align-items:center}.hzc-head>:not(.hzc-p){flex:1;min-width:0}.hzc-head .hzc-p{width:60px;height:60px}
.hzc-foot .hzc-note.hzc-hear{display:flex;gap:8px;align-items:center;font-size:14px}.hzc-foot .hzc-hear[hidden]{display:none}
.hzc-box{position:fixed;right:16px;bottom:16px;z-index:9000;display:flex;flex-direction:column;width:380px;max-width:calc(100vw - 32px);height:min(600px,calc(100dvh - 32px));background:#fffdf8;color:#24312b;border:1px solid #cbb78f;border-radius:14px;box-shadow:0 16px 48px rgba(0,0,0,.24);font:400 15px/1.6 system-ui,-apple-system,"PingFang SC",sans-serif;overflow:hidden;text-align:left}
.hzc-box[hidden],.hzc-cat[hidden]{display:none}
.hzc-box button{margin:0;min-height:44px;padding:0 14px;border:1px solid #193d30;border-radius:9px;background:none;color:#193d30;font:500 14px/1.2 inherit;font-family:inherit;cursor:pointer;width:auto;white-space:nowrap;flex:none}
.hzc-box button.main{background:#193d30;color:#fff}.hzc-box button:disabled{opacity:.5;cursor:default}
.hzc-box button:focus-visible,.hzc-cat:focus-visible,.hzc-box textarea:focus-visible,.hzc-box select:focus-visible{outline:2px solid #b08d57;outline-offset:2px}
.hzc-top{display:flex;align-items:center;gap:2px;padding:6px 6px 6px 14px;border-bottom:1px solid #e6dcc6}
.hzc-top b{flex:1;font-weight:600;font-size:15px}.hzc-top button{border:0;padding:0 9px;color:#193d30}.hzc-top button[aria-pressed=true]{text-decoration:underline;text-underline-offset:5px}
.hzc-top .x{width:44px;padding:0;font-size:22px}
.hzc-body{flex:1;overflow-y:auto;overscroll-behavior:contain;padding:14px;display:flex;flex-direction:column;gap:10px}
.hzc-msg{max-width:88%;padding:9px 12px;border-radius:12px;background:#f1ece0;white-space:pre-wrap;overflow-wrap:anywhere;align-self:flex-start}
.hzc-msg.me{align-self:flex-end;background:#193d30;color:#fff}.hzc-msg.err{background:#fbe9e4;color:#8a2c16}
.hzc-card{border:1px solid #cbb78f;border-radius:12px;padding:12px;background:#fff;white-space:pre-wrap;overflow-wrap:anywhere}
.hzc-card b{display:block;font-weight:600}.hzc-card small{display:block;color:#5d6a63;font-size:13px}.hzc-card p{margin:6px 0 0}
.hzc-row{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
.hzc-foot{border-top:1px solid #e6dcc6;padding:10px 12px calc(10px + env(safe-area-inset-bottom))}.hzc-foot form{display:flex;gap:8px;align-items:flex-end;margin:0}
.hzc-box textarea,.hzc-box select{width:100%;margin:0;padding:10px 12px;border:1px solid #b9b3a3;border-radius:9px;background:#fff;color:#24312b;font:400 16px/1.4 inherit;font-family:inherit;resize:none;min-height:44px}
.hzc-foot small{display:block;margin-top:6px;color:#5d6a63;font-size:12px;line-height:1.4}
.hzc-last{display:flex;gap:10px;align-items:center;margin-top:6px}.hzc-last small{flex:1;min-width:0;margin:0}.hzc-box .hzc-bye{border-color:#b08d57}.hzc-box .hzc-bye[hidden]{display:none}
.hzc-box .hzc-ic{width:44px;padding:0;border-color:#b9b3a3;display:flex;align-items:center;justify-content:center}.hzc-ic svg{width:22px;height:22px}
.hzc-box .hzc-ic.on{background:#8a2c16;border-color:#8a2c16;color:#fff}.hzc-foot form{flex-wrap:wrap}.hzc-foot form textarea{flex:1;min-width:0;width:0}
.hzc-pick{flex:0 0 100%;display:flex;flex-wrap:wrap;gap:8px;align-items:center}.hzc-pick[hidden]{display:none}.hzc-pick img{height:56px;max-width:120px;object-fit:cover;border-radius:8px;border:1px solid #cbb78f}
.hzc-n{position:absolute;top:-5px;right:-5px;min-width:22px;height:22px;padding:0 6px;border-radius:11px;background:#8a2c16;color:#fff;font:600 13px/22px system-ui,sans-serif;text-align:center;pointer-events:none}.hzc-n[hidden]{display:none}
.hzc-tip{position:fixed;z-index:35;width:max-content;max-width:min(260px,calc(100vw - 24px));padding:12px;border:1px solid #cbb78f;border-radius:12px;background:#fffdf8;color:#24312b;font:400 15px/1.45 system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;box-shadow:0 8px 24px rgba(25,61,48,.2)}
.hzc-left{display:block;margin-top:2px;color:#5d6a63;font-size:13px}.hzc-tip .hzc-row{gap:6px}
.hzc-tip button{min-height:44px;margin:0;padding:0 14px;border:1px solid #193d30;border-radius:9px;background:none;color:#193d30;font:500 14px/1.2 inherit;font-family:inherit;cursor:pointer}.hzc-tip button.main{background:#193d30;color:#fff}
.hzc-do{display:flex;gap:8px;align-items:center;min-height:44px;padding:6px 0;border-top:1px solid #eee5d2;color:#24312b;text-decoration:none}.hzc-do b{min-width:22px;color:#8a2c16;font-size:17px}.hzc-do span{flex:1}.hzc-card .hzc-do small{overflow-wrap:anywhere}
.hzc-msg .hzc-mk{display:block;margin-top:8px;border-color:#fff;color:#fff;background:none}
.hzc-msg img{display:block;max-width:100%;max-height:200px;border-radius:8px;margin-bottom:6px}
@media(max-width:899px){.hzc-cat{right:10px;bottom:calc(88px + env(safe-area-inset-bottom));width:50px;height:50px}}
@media(max-width:599px){.hzc-box{inset:auto 0 0 0;width:100%;max-width:none;height:min(86dvh,680px);border-radius:16px 16px 0 0}}
@media print{.hzc{display:none!important}}`;
  document.head.append(css);

  const cat = el('button', 'hzc hzc-cat'), box = el('section', 'hzc hzc-box'), body = el('div', 'hzc-body'), foot = el('div', 'hzc-foot');
  cat.append(pose('head')); box.hidden = true; box.setAttribute('role', 'dialog');
  for (const x of [cat, box]) x.setAttribute('translate', 'no');
  body.setAttribute('aria-live', 'polite');
  const dot = el('span', 'hzc-n'); dot.hidden = true; cat.append(dot);
  const top = el('div', 'hzc-top'), title = el('b'), fresh = el('button'), tab = el('button'), x = el('button', 'x', '×');
  const face = el('button', 'hzc-face'), vol = el('button', 'hzc-ic'), lay = el('div', 'hzc-lay'), line = el('button', 'hzc-line');
  face.append(pose('head')); line.hidden = true; lay.setAttribute('aria-live', 'polite'); lay.append(line);
  top.append(face, title, fresh, tab, vol, x);
  const form = el('form'), input = el('textarea'), send = el('button', 'main'), tip = el('small'), last = el('div', 'hzc-last'), bye = el('button', 'hzc-bye');
  input.rows = 1; input.maxLength = 1500; send.type = 'submit';
  const icon = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const MIC = icon('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'), STOP = icon('<rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor"/>');
  const photo = el('button', 'hzc-ic'), mic = el('button', 'hzc-ic'), pick = el('div', 'hzc-pick'), note = el('small', 'hzc-note');
  photo.innerHTML = icon('<path d="M4 8h3l1.5-2.5h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/>'); mic.innerHTML = MIC;
  pick.hidden = true; note.hidden = true; note.setAttribute('role', 'status');
  form.append(pick, photo, mic, input, send); foot.append(form, note, last); last.append(tip, bye);
  box.append(top, lay, body, foot); document.body.append(cat, box);
  let rec = null, img = '', view = 'chat', busy = false, writing = '', waiting = null, warm = 0;

  // 说一句：换样子、动一下、出字、出声；不连着重复；静音时只出字
  const VOL = icon('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/>'), OFF = icon('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>');
  const W = { 'zh-CN': { off: '静音', on: '打开声音', tap: '点一点合小满，听它说话', hear: '听一听', bye: '下班啦' }, 'zh-TW': { off: '靜音', on: '打開聲音', tap: '點一點合小滿，聽它說話', hear: '聽一聽', bye: '下班啦' } }, own = () => W[lang()], words = l => l[lang() === 'zh-TW' ? 3 : 2];
  const au = new Audio(), MUTE = 'houzy-cat-mute', LAST = 'houzy-cat-last', bag = {}; let mute = false, gone = 0;
  au.preload = 'none'; try { mute = localStorage.getItem(MUTE) === '1'; } catch { /* 记不住就当开着 */ }
  const clock = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuala_Lumpur', hour: '2-digit', minute: '2-digit' }).format(new Date());
  function next(kind) {
    const morning = clock() >= '05:00' && clock() < '11:00', all = LINES[kind].filter(l => kind !== 'on' || morning || !['m0', 'm3', 'm4'].includes(l[0]));
    if (!bag[kind]?.length) {
      const b = bag[kind] = all.map(l => [Math.random(), l]).sort((a, c) => a[0] - c[0]).map(x => x[1]); let last; try { last = sessionStorage.getItem(LAST); } catch { /* 没有存过 */ }
      if (b.length > 1 && b.at(-1)[0] === last) b.unshift(b.pop());
    }
    const l = bag[kind].pop(); try { sessionStorage.setItem(LAST, l[0]); } catch { /* 存不了也没关系 */ } return l;
  }
  const hop = e => { e.classList.remove('hzc-hop'); void e.offsetWidth; e.classList.add('hzc-hop'); };
  const quiet = () => { au.pause(); clearTimeout(gone); line.hidden = true; }, fade = ms => { clearTimeout(gone); gone = setTimeout(() => { line.hidden = true; }, ms); };
  function sound(l) { au.pause(); if (mute || rec) return false; au.src = '/portal/voice/cat/' + l[0] + '.mp3?v=1'; au.play()?.catch(e => { if (e.name !== 'AbortError') fade(3500); }); return true; }
  au.onended = () => fade(1500);
  function speak(l) {
    if (!own()) { hop(face.firstChild); return; }
    const look = pose(l[1]); line.replaceChildren(look, el('span', '', words(l))); line.hidden = false; hop(look); fade(sound(l) ? 12000 : 3500);
  }
  const tap = () => speak(next('tap'));
  face.onclick = line.onclick = tap;
  bye.onclick = () => speak(next('off'));
  vol.onclick = () => { mute = !mute; try { localStorage.setItem(MUTE, mute ? '1' : '0'); } catch { /* 存不了就只这次 */ } if (mute) { au.pause(); fade(1500); } labels(); };

  async function post(path, data) {
    const s = saved();
    if (!s?.access_token || s.expires_at * 1000 < Date.now()) throw Error(t().login);
    let r; try { r = await fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: 'Bearer ' + s.access_token }, body: JSON.stringify(data) }); } catch { throw Error(t().net); }
    if (!r.ok) { const d = await r.json().catch(() => null); throw Error(d?.error || d?.message || t().net); }
    return r;
  }
  const call = async (path, data) => (await post(path, data)).json().catch(() => null);
  // 回答一边写一边显示：每行一个 JSON
  async function askCat(data, live) {
    const r = await post('/functions/v1/houzy-assistant', data), reader = r.body.getReader(), dec = new TextDecoder();
    let buf = '', text = '', fail = '';
    try {
      for (;;) {
        const { done, value } = await reader.read(); buf += done ? '\n' : dec.decode(value, { stream: true });
        const lines = buf.split('\n'); buf = lines.pop();
        for (const line of lines) {
          if (!line.trim()) continue;
          const x = JSON.parse(line);
          if (x.done) return x.done;
          if (x.error) fail = x.error;
          if (x.d) live(text += x.d);
        }
        if (done) break;
      }
    } catch { /* 断线：当作没答完 */ }
    throw Error(fail || t().net);
  }
  // 还没做的事：都用现有接口，看不看得到由数据库按各人权限决定
  const DAY = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date()), CNT = store + '-todo';
  let todo = null; try { todo = JSON.parse(sessionStorage.getItem(CNT)); } catch { /* 没有存过 */ }
  const total = () => (todo?.rows || []).reduce((n, x) => n + x.n, 0);
  async function readTodo() {
    const s = saved(); if (!s?.access_token || s.expires_at * 1000 < Date.now()) throw Error(t().login);
    const me = s.user.id, get = async q => { const r = await fetch(BASE + '/rest/v1/' + q, { cache: 'no-store', headers: { apikey: KEY, Authorization: 'Bearer ' + s.access_token } }); if (!r.ok) throw Error(r.status); return r.json(); }, rpc = f => call('/rest/v1/rpc/' + f, {});
    const got = await Promise.allSettled([rpc('get_my_profile'), rpc('staff_today'), rpc('renovation_confirm_todos'), rpc('renovation_my_todos'), rpc('renovation_site_my'),
      get(`work_items?select=title&owner_id=eq.${me}&done_at=is.null&on_date=lte.${DAY()}&order=on_date&limit=50`),
      get(`orders?select=order_no,status&status=in.(draft,paid)&or=(staff_id.eq.${me},follower_id.eq.${me})&order=created_at.desc&limit=100`)]);
    const [who, td, ct, rn, site, work, ord] = got.map(x => x.status === 'fulfilled' ? x.value : null), rows = [], add = (k, n, more) => { if (Number(n) > 0) rows.push({ k, n: Number(n), ...(more?.length && { more: more.filter(Boolean).slice(0, 3).join('、').slice(0, 90) }) }); };
    if (!who) throw Error(t().net);
    add('contract_wait', ct?.for_me); add('contract_back', ct?.back?.length);
    for (const k of ['approve', 'refund_approve', 'recon', 'cash', 'issue_confirm', 'delay_confirm', 'recon_problem', 'overdue', 'my_rejected']) add(k, td?.[k]);
    for (const k of ['draft', 'paid']) { const o = (ord || []).filter(x => x.status === k); add(k, o.length, o.map(x => x.order_no)); }
    add('work', work?.length, (work || []).map(x => x.title));
    const sites = (site || []).filter(x => x.state === 'executing'), sum = f => sites.reduce((n, x) => n + Number(x[f] || 0), 0), mine = sites.filter(x => x.duty !== 'follow'), no = mine.filter(x => !x.logged_today);
    add('log', no.length, no.map(x => x.contract_no)); add('issues', mine.reduce((n, x) => n + Number(x.open_issues || 0), 0), mine.filter(x => x.open_issues > 0).map(x => x.contract_no)); add('arriving', sum('arriving'), sites.filter(x => x.arriving > 0).map(x => x.contract_no));
    // 转给我跟的整装单：材料待办在工地资料里
    const mats = (await Promise.allSettled(sites.filter(x => x.duty === 'follow').slice(0, 8).map(async x => ({ x, n: (await call('/rest/v1/rpc/renovation_site_view', { p_project: x.project_id }))?.follow?.todos?.length || 0 }))));
    add('mat', mats.reduce((n, m) => n + (m.value?.n || 0), 0), mats.filter(m => m.value?.n).map(m => m.value.x.contract_no));
    add('reno', rn?.items?.length, [...new Set((rn?.items || []).map(x => x.contract_no))]); add('handover', rn?.handovers?.length);
    todo = { at: Date.now(), day: DAY(), lack: [...got, ...mats].some(x => x.status === 'rejected'), order: ['staff', 'store_manager', 'regional_manager', 'general_manager', 'admin', 'superadmin'].includes(who.role) || (who.extra_roles || []).includes('staff'), rows };
    try { sessionStorage.setItem(CNT, JSON.stringify(todo)); } catch { /* 空间不够就不留 */ }
    mark();
  }
  function mark() { const n = todo?.day === DAY() ? total() : 0; dot.hidden = !n; dot.textContent = n > 99 ? '99+' : n; cat.setAttribute('aria-label', t().open + (n ? '，' + t().left.replace('{}', n) : '')); }
  function todoCard() {
    if (!todo || todo.day !== DAY()) return; const w = t(), c = el('div', 'hzc-card hzc-todo'), h = el('div', 'hzc-head'), b = el('b', '', todo.rows.length ? w.todo : w.clear); h.append(b); c.append(h);
    if (todo.rows.length || !todo.lack) h.prepend(pose(todo.rows.length ? 'remind' : 'done'));
    if (!todo.rows.length && todo.lack) b.textContent = w.part; else if (todo.lack) c.append(el('small', '', w.part));
    for (const x of todo.rows) { const a = el('a', 'hzc-do'), m = el('span', '', w.do[Object.keys(GO).indexOf(x.k)]); a.href = GO[x.k]; if (x.more) m.append(el('small', '', x.more + (x.n > 3 ? '…' : ''))); a.append(el('b', '', x.n), m, el('span', 'hzc-go', '›')); a.lastChild.style.flex = 'none'; c.append(a); }
    return c;
  }
  // 每天第一次打开后台，在小猫旁边说一声；按过「知道了」当天不再跳出来，小猫头上的数字还在
  let tipBox = null;
  const said = () => { try { localStorage.setItem('houzy-cat-day', me0 + DAY()); } catch { /* 存不了就只这次 */ } tipBox?.remove(); tipBox = null; }, me0 = saved().user.id + ' ';
  // 上班问候：每人每天第一次打开，跟没做的事放在同一个气泡；浏览器不让网页自己出声，所以先出字，点「听一听」才有声音
  const once = k => { try { return localStorage.getItem(k) !== me0 + DAY(); } catch { return false; } }, mark1 = k => { try { localStorage.setItem(k, me0 + DAY()); } catch { /* 存不了就算了 */ } }, HI = 'houzy-cat-hi';
  function balloon(l, count) {
    const w = t(), left = w.left.replace('{}', count), go = el('button', 'main', w.see), no = el('button', '', w.later), row = el('div', 'hzc-row'), h = el('div', 'hzc-head'), look = pose(l ? l[1] : 'remind'), txt = el('span', '', w.name + '：' + (l ? words(l) : left)), me = tipBox = el('div', 'hzc hzc-tip');
    if (l && count) txt.append(el('small', 'hzc-left', left)); h.append(look, txt); tipBox.append(h);
    tipBox.setAttribute('role', 'status'); tipBox.setAttribute('translate', 'no'); if (count) row.append(go); row.append(no); tipBox.append(row);
    const close = () => { me.remove(); if (tipBox === me) tipBox = null; };
    if (l && !mute) { const hear = el('button', '', own().hear); hear.onclick = () => { sound(l); hop(look); }; row.insertBefore(hear, no); }
    document.body.append(tipBox);
    const c = cat.getBoundingClientRect(), b = tipBox.getBoundingClientRect(), y = c.top - b.height - 10;
    tipBox.style.left = Math.max(12, Math.min(innerWidth - b.width - 12, c.left + c.width / 2 < innerWidth / 2 ? c.left : c.right - b.width)) + 'px'; tipBox.style.top = (y > 12 ? y : c.bottom + 10) + 'px';
    no.onclick = count ? said : close; go.onclick = () => { said(); show('chat', true); };
    if (!count) setTimeout(close, 20000);   // 只是问候：没按也会自己收起来
  }
  function remind() {
    const hi = own() && once(HI);
    if (tipBox || !box.hidden || document.querySelector('dialog[open]') || !once('houzy-cat-day') || !hi && !total()) return;
    if (hi) mark1(HI); balloon(hi && next('on'), total());
  }
  // 拍的手写单、报价单：交给系统原有的「AI 开单」读，读完仍由员工核对，不会自己提交
  const HOP = 'houzy-cat-order', toFile = async d => new File([await (await fetch(d)).blob()], 'order.jpg', { type: 'image/jpeg' });
  async function makeOrder(d) {
    const quote = document.querySelector('[data-aiorder]');   // 正在整装报价器：填进这份报价
    if (quote && window.QV2_AI?.add) { hide(); quote.click(); if (document.querySelector('#qv-ai[open]')) await window.QV2_AI.add([await toFile(d)]); return; }
    if (typeof window.openAiOrder === 'function' && typeof window.aoAddFiles === 'function') {
      hide(); if (document.getElementById('v-create')?.classList.contains('hidden')) window.goto('create');   // 正在填的新订单不清掉
      window.openAiOrder(); await window.aoAddFiles([await toFile(d)]); window.aoRead(); return;
    }
    try { sessionStorage.setItem(HOP, d); } catch { say(t().nopic, true); return; }
    location.href = 'staff.html?view=create';
  }
  const bubble = (text, cls, look) => { const m = el('div', 'hzc-msg' + (cls ? ' ' + cls : ''), text); if (look) { const d = el('div', 'hzc-say'); d.append(pose(look), m); body.append(d); } else body.append(m); return m; };
  const down = () => { body.scrollTop = body.scrollHeight; };

  function labels() {
    const w = t(); mark(); cat.title = w.name; box.setAttribute('aria-label', w.name);
    title.textContent = w.name; fresh.textContent = w.fresh; tab.textContent = view === 'chat' ? w.list : w.chat; x.setAttribute('aria-label', w.close);
    input.placeholder = w.ph; input.setAttribute('aria-label', w.ph); send.textContent = w.send; photo.setAttribute('aria-label', photo.title = w.pic); if (!rec) mic.setAttribute('aria-label', mic.title = w.mic); tip.textContent = w.tip;
    { const o = own(); vol.style.display = o ? '' : 'none'; vol.innerHTML = mute ? OFF : VOL; if (o) vol.setAttribute('aria-label', vol.title = mute ? o.on : o.off); face.setAttribute('aria-label', o ? o.tap : w.name); bye.hidden = !o; bye.textContent = o?.bye || ''; }
    fresh.hidden = foot.hidden = view !== 'chat'; fresh.style.display = fresh.hidden ? 'none' : ''; foot.style.display = foot.hidden ? 'none' : '';
  }
  function drawChat() {
    labels(); body.replaceChildren(); bubble(t().hello, '', 'wave'); { const p = body.querySelector('.hzc-p'); p.style.cssText = 'pointer-events:auto;cursor:pointer'; p.onclick = tap; } { const c = todoCard(); if (c) body.append(c); }
    talk.forEach((m, at) => {
      const b = bubble((m.pic && !m.img ? '📷 ' : '') + m.text, m.role === 'user' ? 'me' : m.err ? 'err' : '', m.err && at === talk.length - 1 && 'sorry');
      if (m.img) { const i = el('img'); i.src = m.img; i.alt = ''; b.prepend(i); if (todo?.order) { const k = el('button', 'hzc-mk', t().order); k.onclick = () => makeOrder(m.img); b.append(k); } }
      if (m.request) card(m); });
    if (busy) waiting = bubble(writing || t().wait, '', !writing && 'think');
    down();
  }
  function card(m) {
    const w = t(), q = m.request, c = el('div', 'hzc-card'), h = el('div', 'hzc-head'), hd = el('div'); hd.append(el('small', '', q.kind === 'idea' ? w.idea : w.card), el('b', '', q.title)); h.append(pose(m.state === 'sent' ? 'done' : 'write'), hd); c.append(h, el('p', '', q.detail));
    if (q.wanted) c.append(el('p', '', w.wanted + '：' + q.wanted));
    if (q.same_as) c.append(el('small', '', w.same));
    if (m.state === 'sent') c.append(el('small', '', '✓ ' + w.sent));
    else {
      const row = el('div', 'hzc-row'), ok = el('button', 'main', w.submit), no = el('button', '', w.drop); row.append(ok, no); c.append(row);
      no.onclick = () => { delete m.request; keep(); drawChat(); };
      ok.onclick = async () => {
        ok.disabled = no.disabled = true;
        try { await call('/rest/v1/rpc/system_request_submit', { p_page: m.page || page(), p_title: q.title, p_detail: q.detail, p_wanted: q.wanted, p_same: q.same_as, p_kind: q.kind || 'fix' }); m.state = 'sent'; keep(); drawChat(); }
        catch (e) { ok.disabled = no.disabled = false; c.querySelector('.hzc-err')?.remove(); c.append(el('small', 'hzc-err', e.message)); }
      };
    }
    body.append(c);
  }
  const say = (text, bad, look) => { note.textContent = text || ''; if (look) note.replaceChildren(pose(look), el('span', '', text)); note.classList.toggle('hzc-hear', !!look); note.hidden = !text; note.classList.toggle('hzc-err', !!bad); };
  const fit = () => { input.rows = 1; while (input.rows < 5 && input.scrollHeight > input.clientHeight + 2) input.rows++; };
  // 照片：先缩小再放着，跟下一句一起发
  const file = cam => { const f = el('input'); f.type = 'file'; f.accept = 'image/*'; if (cam) f.setAttribute('capture', 'environment'); f.onchange = () => f.files[0] && usePhoto(f.files[0]); f.click(); };
  let choosing = false;
  function drawPick(choose) {
    choosing = !!choose; pick.replaceChildren(); pick.hidden = !choose && !img;
    if (choose) for (const [name, cam] of [[t().cam, true], [t().album, false]]) { const b = el('button', '', name); b.onclick = () => { drawPick(); file(cam); }; pick.append(b); }
    else if (img) { const i = el('img'), no = el('button', '', t().unpic); i.src = img; i.alt = ''; no.onclick = () => { img = ''; drawPick(); }; pick.append(i); if (todo?.order) { const k = el('button', 'main', t().order); k.onclick = () => { const d = img; img = ''; drawPick(); makeOrder(d); }; pick.append(k); } pick.append(no); }
  }
  async function usePhoto(f) {
    say(); const url = URL.createObjectURL(f), i = new Image();
    try {
      i.src = url; await i.decode(); const k = Math.min(1, 2200 / Math.max(i.naturalWidth, i.naturalHeight)), c = el('canvas'), g = c.getContext('2d');
      c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k)); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0, c.width, c.height);
      img = c.toDataURL('image/jpeg', .82); drawPick();
    } catch { say(t().nopic, true); } finally { URL.revokeObjectURL(url); }
  }
  photo.onclick = () => { if (matchMedia('(pointer:coarse)').matches) drawPick(!choosing); else file(false); };
  input.addEventListener('paste', e => { const f = [...e.clipboardData?.files || []].find(x => x.type.startsWith('image/')); if (f) { e.preventDefault(); usePhoto(f); } });
  // 语音：最长 1 分钟，写成文字放进输入框，员工看过再发送
  function micOff() { mic.innerHTML = MIC; mic.classList.remove('on'); mic.setAttribute('aria-label', mic.title = t().mic); }
  function stopMic(drop) { if (!rec) return; rec.drop = drop; clearTimeout(rec.timer); if (rec.r?.state === 'recording') rec.r.stop(); else if (drop) { rec = null; micOff(); mic.disabled = false; } }
  async function startMic() {
    quiet(); say(); const me = rec = {}; mic.disabled = true; let s;
    try {
      s = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (me.drop) { s.getTracks().forEach(x => x.stop()); return; }   // 还没允许麦克风就关掉了窗口
      const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find(x => MediaRecorder.isTypeSupported(x)), parts = [];
      const r = me.r = new MediaRecorder(s, { ...(type && { mimeType: type }), audioBitsPerSecond: 48000 });
      r.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
      r.onstop = async () => {
        s.getTracks().forEach(x => x.stop()); clearTimeout(me.timer); rec = null; micOff(); say();
        if (me.drop || !parts.length) { mic.disabled = false; return; }
        mic.disabled = true; say(t().heard);
        try {
          const audio = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(new Blob(parts, { type: r.mimeType || type || 'audio/mp4' })); });
          const d = await call('/functions/v1/houzy-assistant', { audio });
          if (!d?.text) throw Error(t().net);
          input.value = (input.value.trim() + ' ' + d.text).trim().slice(0, 1500); say(); fit();
        } catch (e) { say(e.message || t().net, true); }
        mic.disabled = false;
      };
      r.start(); me.timer = setTimeout(() => stopMic(), 60000);
      mic.innerHTML = STOP; mic.classList.add('on'); mic.setAttribute('aria-label', mic.title = t().stop); say(t().hear, false, 'listen');
    } catch { s?.getTracks().forEach(x => x.stop()); if (rec === me) { rec = null; micOff(); say(t().nomic, true); } }
    mic.disabled = false;
  }
  mic.onclick = () => rec ? stopMic() : startMic();
  async function ask(text, pic) {
    busy = true; writing = ''; send.disabled = true; const mine = talk;
    talk.push({ role: 'user', text, ...(pic && { pic: 1, img: pic }) }); keep(); drawChat();
    try {
      const p = page(), sent = talk.filter(m => !m.err).slice(-12), at = sent.findLastIndex(m => m.img);   // 接着问同一张照片时也带上
      const a = await askCat({ stream: true, page: p, lang: lang(), messages: sent.map(m => ({ role: m.role, text: m.text })), ...(at >= 0 && { image: sent[at].img, image_back: sent.length - 1 - at }), ...(todo?.day === DAY() && { todo: Object.fromEntries(todo.rows.map(x => [x.k, x.n])) }) }, text => {
        if (talk !== mine) return; writing = text; if (view !== 'chat' || !waiting?.isConnected) return;
        const low = body.scrollHeight - body.scrollTop - body.clientHeight < 60; waiting.previousSibling?.classList.contains('think') && waiting.previousSibling.remove(); waiting.textContent = text; if (low) down();   // 员工往上翻看时不抢
      });
      mine.push({ role: 'assistant', text: a.answer, page: p, ...(a.request && { request: a.request }) });
    } catch (e) { mine.push({ role: 'assistant', text: e.message, err: true }); if (mine === talk && !input.value && !img) { input.value = text === t().look && pic ? '' : text; img = pic || ''; drawPick(); fit(); } }
    busy = false; send.disabled = false; keep(); if (view === 'chat') drawChat();
  }
  async function drawList() {
    labels(); body.replaceChildren(); const w = t();
    let d; try { d = await call('/rest/v1/rpc/system_request_list', {}); } catch (e) { bubble(e.message, 'err', 'sorry'); return; }
    if (view !== 'list') return;
    body.replaceChildren();
    if (!d.rows.length) return void bubble(w.none, '', 'lie');
    for (const r of d.rows) {
      const c = el('div', 'hzc-card'), when = new Date(r.created_at).toLocaleDateString(lang(), { month: 'numeric', day: 'numeric' });
      c.append(el('small', '', [w.kinds[r.kind === 'idea' ? 1 : 0], w.st[r.status], when, r.page, r.by_name && w.by + ' ' + r.by_name, r.people > 1 && w.people.replace('{}', r.people)].filter(Boolean).join(' · ')), el('b', '', r.title), el('p', '', r.detail));
      if (r.wanted) c.append(el('p', '', w.wanted + '：' + r.wanted));
      if (!d.manage) { if (r.reply) c.append(el('p', '', w.say + '：' + r.reply)); }
      else {
        const s = el('select'), note = el('textarea'), row = el('div', 'hzc-row'), ok = el('button', 'main', w.save), msg = el('small');
        for (const k in w.st) s.append(new Option(w.st[k], k, false, k === r.status));
        s.setAttribute('aria-label', w.list); note.rows = 1; note.maxLength = 500; note.value = r.reply; note.placeholder = w.reply; note.setAttribute('aria-label', w.reply);
        row.append(s, note, ok); c.append(row, msg);
        ok.onclick = async () => { ok.disabled = true; try { await call('/rest/v1/rpc/system_request_update', { p_id: r.id, p_status: s.value, p_reply: note.value }); msg.textContent = '✓ ' + w.ok; } catch (e) { msg.textContent = e.message; } ok.disabled = false; };
      }
      body.append(c);
    }
  }
  function show(next, top) {
    if (next === 'chat') { said(); readTodo().then(() => { if (view !== 'chat' || box.hidden || busy) return; const old = body.querySelector('.hzc-todo'), c = todoCard(); if (old) old.replaceWith(c); else { body.children[0].after(c); if (!top && talk.length) down(); } if (img) drawPick(); }, () => {}); }
    // 打开聊天时先让服务器准备好资料，第一句答得快；不算次数
    if (next === 'chat' && Date.now() - warm > 240000) { warm = Date.now(); post('/functions/v1/houzy-assistant', { warm: true }).catch(() => {}); }
    view = next; box.hidden = false; cat.hidden = true; if (view === 'chat') { drawChat(); if (top) body.scrollTop = 0; } else drawList(); }
  function hide() { stopMic(true); say(); quiet(); box.hidden = true; cat.hidden = false; cat.focus(); }
  // 拖动小猫：松手记住位置（这台设备）；窗口变小时不会跑出画面
  const SPOT = 'houzy-cat-spot', M = 6; let from = null, moved = false, spot = null;
  try { spot = JSON.parse(localStorage.getItem(SPOT)); } catch { /* 没有存过 */ }
  function place() {   // 位置存成比例，换横屏、改窗口大小也合适
    if (!(spot?.x >= 0 && spot.x <= 1 && spot.y >= 0 && spot.y <= 1)) return;
    const w = cat.offsetWidth || 56;
    cat.style.cssText = `left:${M + spot.x * (innerWidth - w - 2 * M)}px;top:${M + spot.y * (innerHeight - w - 2 * M)}px;right:auto;bottom:auto`;
  }
  cat.addEventListener('pointerdown', e => { if (e.button) return; const r = cat.getBoundingClientRect(); from = { x: e.clientX, y: e.clientY, l: r.left, t: r.top }; moved = false; cat.setPointerCapture(e.pointerId); });
  cat.addEventListener('pointermove', e => {
    if (!from) return;
    const dx = e.clientX - from.x, dy = e.clientY - from.y;
    if (!moved && Math.hypot(dx, dy) < 8) return;   // 手指轻微抖动仍算点击
    moved = true; cat.classList.add('drag');
    const w = cat.offsetWidth, part = (v, size) => Math.min(1, Math.max(0, (v - M) / (size - w - 2 * M)));
    spot = { x: part(from.l + dx, innerWidth), y: part(from.t + dy, innerHeight) }; place();
  });
  const drop = () => { if (!from) return; from = null; cat.classList.remove('drag'); if (moved) try { localStorage.setItem(SPOT, JSON.stringify(spot)); } catch { /* 存不了就只这次有效 */ } };
  cat.addEventListener('pointerup', drop); cat.addEventListener('pointercancel', drop);
  addEventListener('resize', place); place();
  cat.onclick = e => { if (moved && e.detail) { moved = false; return; } const hi = own() && once(HI); if (hi) mark1(HI); show('chat'); speak(next(hi ? 'on' : 'tap')); if (matchMedia('(min-width:900px)').matches) input.focus(); };
  x.onclick = hide; tab.onclick = () => show(view === 'chat' ? 'list' : 'chat');
  fresh.onclick = () => { if (busy) return; stopMic(true); say(); img = ''; drawPick(); input.value = ''; fit(); talk = []; keep(); drawChat(); };
  box.addEventListener('keydown', e => e.stopPropagation());   // 页面自己的快捷键不受打字影响
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !box.hidden) { e.stopPropagation(); hide(); } }, true);
  form.onsubmit = e => { e.preventDefault(); if (busy || rec) return; const pic = img, text = input.value.trim() || (pic ? t().look : ''); if (!text) return; input.value = ''; img = ''; drawPick(); say(); fit(); ask(text, pic); };
  input.addEventListener('input', fit);
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); form.requestSubmit(); } });
  window.HouzyAssistant = { show };
  labels();
  // 等页面自己的资料先读完；10 分钟内换页不重读
  setTimeout(() => (todo?.day === DAY() && Date.now() - todo.at < 600000 ? Promise.resolve() : readTodo()).then(remind, () => {}), 3000);
  // 从别的页面带照片过来开单：等新订单页打开，带一次就删
  if (/staff\.html$/.test(location.pathname)) { let d = ''; try { d = sessionStorage.getItem(HOP) || ''; sessionStorage.removeItem(HOP); } catch { /* 没有 */ }
    if (d) { let n = 0; const go = setInterval(() => { if (++n > 60) return clearInterval(go); if (document.getElementById('v-create')?.classList.contains('hidden') !== false) return; clearInterval(go); makeOrder(d); }, 500); } }
  if (new URLSearchParams(location.search).get('assistant') === 'requests') show('list');   // 点手机通知进来
})();
