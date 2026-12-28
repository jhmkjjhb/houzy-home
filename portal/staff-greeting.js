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
      ['把今天最想完成的一件事写下来。', '把今天最想完成的一件事寫下來。', 'Write down the one thing you most want done today.', 'Tulis satu perkara yang paling ingin disiapkan hari ini.', 'เขียนเรื่องที่อยากทำให้เสร็จที่สุดวันนี้ไว้หนึ่งอย่าง'],
      ['深呼吸一下，今天会顺顺利利。', '深呼吸一下，今天會順順利利。', 'Take a deep breath. Today will go well.', 'Tarik nafas dalam-dalam. Hari ini pasti lancar.', 'หายใจลึก ๆ วันนี้จะราบรื่น'],
      ['早起的你，已经赢了一步。', '早起的你，已經贏了一步。', 'Up early? You’re already a step ahead.', 'Bangun awal, anda sudah selangkah di hadapan.', 'ตื่นเช้าแบบนี้ นำไปแล้วหนึ่งก้าว'],
      ['窗外空气正好，先走两步再坐下。', '窗外空氣正好，先走兩步再坐下。', 'The morning air is nice. Stretch your legs before you sit.', 'Udara pagi nyaman. Berjalan sekejap sebelum duduk.', 'อากาศเช้ากำลังดี เดินสักหน่อยก่อนนั่งทำงาน'],
      ['不用一下子做完，先做第一件。', '不用一下子做完，先做第一件。', 'No need to do it all at once. Just start with the first.', 'Tak perlu siap semua sekali gus. Mulakan dengan yang pertama.', 'ไม่ต้องทำให้เสร็จทีเดียว เริ่มจากเรื่องแรกก่อน'],
      ['昨天的事放下，今天重新开始。', '昨天的事放下，今天重新開始。', 'Leave yesterday behind. Today is a fresh start.', 'Lupakan semalam. Hari ini permulaan baharu.', 'วางเรื่องเมื่อวานไว้ วันนี้เริ่มใหม่'],
      ['跟身边的同事说声早吧。', '跟身邊的同事說聲早吧。', 'Say good morning to the person next to you.', 'Ucapkan selamat pagi kepada rakan di sebelah.', 'ทักทายเพื่อนร่วมงานข้าง ๆ สักคำนะ'],
      ['愿你今天遇到的都是好客户。', '願你今天遇到的都是好客戶。', 'May every customer you meet today be a good one.', 'Semoga semua pelanggan hari ini baik-baik belaka.', 'ขอให้วันนี้เจอแต่ลูกค้าดี ๆ'],
      ['桌面收一收，脑子也清爽。', '桌面收一收，腦子也清爽。', 'A tidy desk makes a clear head.', 'Meja kemas, fikiran pun lapang.', 'จัดโต๊ะสักนิด สมองก็โล่งขึ้น'],
      ['又见面了，今天也辛苦你。', '又見面了，今天也辛苦你。', 'Good to see you again. Thanks for being here.', 'Jumpa lagi. Terima kasih kerana hadir.', 'เจอกันอีกแล้ว วันนี้ก็ฝากด้วยนะ'],
      ['听首喜欢的歌，心情先开工。', '聽首喜歡的歌，心情先開工。', 'Play a song you like and start on a good note.', 'Dengar lagu kegemaran, mulakan dengan ceria.', 'ฟังเพลงที่ชอบสักเพลง เริ่มวันด้วยอารมณ์ดี'],
      ['准备好了吗？今天从容一点。', '準備好了嗎？今天從容一點。', 'Ready? Take it at your own pace today.', 'Sudah sedia? Buat dengan tenang hari ini.', 'พร้อมหรือยัง วันนี้ทำแบบสบาย ๆ นะ'],
      ['每一个温暖的家，都有你的一份力。', '每一個溫暖的家，都有你的一份力。', 'Every warm home we build has a bit of you in it.', 'Setiap rumah yang selesa ada sumbangan anda.', 'บ้านอบอุ่นทุกหลังมีแรงของคุณอยู่ด้วย'],
      ['今天的你，状态看起来很好。', '今天的你，狀態看起來很好。', 'You’ve got this today.', 'Anda pasti boleh hari ini.', 'วันนี้คุณทำได้แน่นอน'],
    ] },
    { from: 9, hi: ['上午好', '上午好', 'Good morning', 'Selamat pagi', 'สวัสดีตอนเช้า'], say: [
      ['咖啡还热着，趁精神好先做最重要的事。', '咖啡還熱著，趁精神好先做最重要的事。', 'Fresh mind, fresh coffee. Start with what matters most.', 'Fikiran segar, kopi panas. Mulakan yang paling penting.', 'สมองกำลังสดชื่น เริ่มจากเรื่องสำคัญที่สุดก่อน'],
      ['状态不错，保持下去。', '狀態不錯，保持下去。', 'You’re off to a good start. Keep it going.', 'Permulaan yang baik. Teruskan.', 'เริ่มต้นได้ดี รักษาจังหวะนี้ไว้'],
      ['给客户一个微笑，今天会更顺。', '給客戶一個微笑，今天會更順。', 'A smile for your customer goes a long way.', 'Senyuman untuk pelanggan membawa hari yang baik.', 'ยิ้มให้ลูกค้าสักนิด วันนี้จะราบรื่นขึ้น'],
      ['忙的时候也别忘了喝水。', '忙的時候也別忘了喝水。', 'Busy morning? Don’t forget to drink some water.', 'Sibuk pun, jangan lupa minum air.', 'ยุ่งแค่ไหนก็อย่าลืมดื่มน้ำนะ'],
      ['有难处就说，大家一起想办法。', '有難處就說，大家一起想辦法。', 'Stuck on something? Ask, we’ll work it out together.', 'Ada masalah? Beritahu, kita cari jalan bersama.', 'ติดตรงไหนบอกได้ เราช่วยกันคิด'],
      ['把一件小事做好，就是好的开始。', '把一件小事做好，就是好的開始。', 'One small thing done well is a good start.', 'Satu perkara kecil yang siap ialah permulaan yang baik.', 'ทำเรื่องเล็ก ๆ ให้ดี ก็เป็นการเริ่มต้นที่ดี'],
      ['难的先做，下午就轻松了。', '難的先做，下午就輕鬆了。', 'Do the hard one first and enjoy an easier afternoon.', 'Buat yang susah dahulu, petang nanti lebih ringan.', 'ทำเรื่องยากก่อน บ่ายจะสบายขึ้น'],
      ['一次只做一件，反而更快。', '一次只做一件，反而更快。', 'One thing at a time is often faster.', 'Satu kerja pada satu masa, sebenarnya lebih cepat.', 'ทำทีละอย่าง กลับเร็วกว่า'],
      ['尺寸多量一次，心里更踏实。', '尺寸多量一次，心裡更踏實。', 'Measure once more and rest easy.', 'Ukur sekali lagi, hati lebih tenang.', 'วัดขนาดซ้ำอีกครั้ง จะได้สบายใจ'],
      ['耐心听客户说完，答案常常就在里面。', '耐心聽客戶說完，答案常常就在裡面。', 'Hear the customer out. The answer is often in there.', 'Dengar pelanggan hingga habis. Jawapannya sering ada di situ.', 'ฟังลูกค้าให้จบ คำตอบมักอยู่ในนั้น'],
      ['坐久了吗？起来走一走。', '坐久了嗎？起來走一走。', 'Been sitting a while? Take a short walk.', 'Sudah lama duduk? Bangun berjalan sekejap.', 'นั่งนานแล้วหรือยัง ลุกเดินสักหน่อย'],
      ['记下来的事，才不会忘。', '記下來的事，才不會忘。', 'Write it down and you won’t forget it.', 'Catat dahulu supaya tidak lupa.', 'จดไว้ จะได้ไม่ลืม'],
      ['谢谢你把细节放在心上。', '謝謝你把細節放在心上。', 'Thank you for caring about the details.', 'Terima kasih kerana mementingkan perincian.', 'ขอบคุณที่ใส่ใจในรายละเอียด'],
      ['节奏刚刚好，继续往前走。', '節奏剛剛好，繼續往前走。', 'Nice pace. Keep moving.', 'Rentak yang baik. Teruskan langkah.', 'จังหวะกำลังดี เดินหน้าต่อเลย'],
      ['帮同事一个小忙，大家都轻松。', '幫同事一個小忙，大家都輕鬆。', 'A small favour for a teammate makes it easier for everyone.', 'Bantu rakan sedikit, semua jadi lebih mudah.', 'ช่วยเพื่อนร่วมงานสักนิด ทุกคนก็สบายขึ้น'],
      ['进展慢一点没关系，方向对就好。', '進展慢一點沒關係，方向對就好。', 'Slow is fine as long as the direction is right.', 'Perlahan pun tak mengapa, asalkan arahnya betul.', 'ช้าหน่อยไม่เป็นไร ขอแค่ทิศทางถูก'],
      ['看看远处，让眼睛歇一歇。', '看看遠處，讓眼睛歇一歇。', 'Look into the distance and rest your eyes.', 'Pandang jauh sekejap, rehatkan mata.', 'มองไกล ๆ พักสายตาสักครู่'],
      ['你认真的样子，客户看得到。', '你認真的樣子，客戶看得到。', 'Customers notice how much you care.', 'Pelanggan nampak kesungguhan anda.', 'ลูกค้ามองเห็นความตั้งใจของคุณ'],
      ['完成一项就打个勾，很有成就感。', '完成一項就打個勾，很有成就感。', 'Tick things off as you go. It feels good.', 'Tandakan setiap yang siap. Rasa puas hati.', 'ทำเสร็จหนึ่งอย่างก็ติ๊กไว้ รู้สึกดีมาก'],
      ['今天的努力，会变成别人家的风景。', '今天的努力，會變成別人家的風景。', 'Today’s work becomes the view in someone’s home.', 'Usaha hari ini menjadi keindahan rumah seseorang.', 'งานที่ทำวันนี้ จะเป็นความสวยงามในบ้านของใครสักคน'],
    ] },
    { from: 12, hi: ['中午好', '午安', 'Good afternoon', 'Selamat tengah hari', 'สวัสดีตอนเที่ยง'], say: [
      ['先放下手上的事，歇一歇。', '先放下手上的事，歇一歇。', 'Put things down for a bit and take a break.', 'Berhenti sekejap dan berehat.', 'วางงานลงสักครู่ แล้วพักก่อน'],
      ['记得按时吃饭，别饿着。', '記得按時吃飯，別餓著。', 'Remember to take your lunch break.', 'Jangan lupa ambil masa rehat tengah hari.', 'อย่าลืมพักเที่ยงนะ'],
      ['上午辛苦了，休息一下再继续。', '上午辛苦了，休息一下再繼續。', 'Good work this morning. Rest a little, then carry on.', 'Terima kasih untuk pagi ini. Rehat dahulu, kemudian sambung.', 'เช้านี้เหนื่อยมาแล้ว พักสักหน่อยค่อยทำต่อ'],
      ['闭上眼睛歇五分钟，下午更有精神。', '閉上眼睛歇五分鐘，下午更有精神。', 'Rest your eyes for five minutes. The afternoon will thank you.', 'Pejam mata lima minit, petang nanti lebih segar.', 'หลับตาพักสักห้านาที บ่ายจะสดชื่นขึ้น'],
      ['半天过去了，你做得很好。', '半天過去了，你做得很好。', 'Halfway through the day. You’re doing well.', 'Separuh hari sudah berlalu. Syabas.', 'ผ่านไปครึ่งวันแล้ว คุณทำได้ดีมาก'],
      ['外面太阳大，出门记得带水。', '外面太陽大，出門記得帶水。', 'It’s hot out. Take some water with you.', 'Cuaca panas di luar. Bawa air bersama.', 'ข้างนอกแดดแรง ออกไปอย่าลืมพกน้ำ'],
      ['跟同事聊两句，换换脑筋。', '跟同事聊兩句，換換腦筋。', 'Chat with a colleague and reset your mind.', 'Berbual sekejap dengan rakan, segarkan fikiran.', 'คุยกับเพื่อนร่วมงานสักหน่อย เปลี่ยนบรรยากาศ'],
      ['手机放一边，好好休息。', '手機放一邊，好好休息。', 'Put the phone aside and have a proper break.', 'Letak telefon ke tepi dan berehat betul-betul.', 'วางมือถือไว้ก่อน แล้วพักให้เต็มที่'],
      ['慢慢来，别赶，身体要紧。', '慢慢來，別趕，身體要緊。', 'No rush. Look after yourself first.', 'Jangan tergesa-gesa. Kesihatan diutamakan.', 'ไม่ต้องรีบ สุขภาพสำคัญกว่า'],
      ['到阴凉的地方坐一坐。', '到陰涼的地方坐一坐。', 'Find a cool spot and sit for a while.', 'Cari tempat teduh dan duduk sekejap.', 'หาที่ร่ม ๆ นั่งพักสักครู่'],
      ['今天午休想做点什么？', '今天午休想做點什麼？', 'Any plans for your break today?', 'Ada rancangan untuk waktu rehat hari ini?', 'พักเที่ยงวันนี้อยากทำอะไรดี'],
      ['给家人发个消息，问声好。', '給家人發個消息，問聲好。', 'Send your family a quick hello.', 'Hantar pesanan ringkas kepada keluarga.', 'ส่งข้อความทักทายครอบครัวสักหน่อย'],
      ['休息好，才走得远。', '休息好，才走得遠。', 'Rest well and you’ll go further.', 'Rehat cukup, barulah boleh pergi jauh.', 'พักให้ดี ถึงจะไปได้ไกล'],
      ['上午没做完的，下午接着来。', '上午沒做完的，下午接著來。', 'What’s left from the morning can wait for the afternoon.', 'Yang belum siap pagi tadi, sambung petang nanti.', 'งานเช้าที่ยังไม่เสร็จ บ่ายค่อยทำต่อ'],
      ['散个步，十分钟就很好。', '散個步，十分鐘就很好。', 'A ten-minute walk does wonders.', 'Berjalan sepuluh minit pun sudah bagus.', 'เดินเล่นสักสิบนาทีก็ดีมากแล้ว'],
      ['闭目养神，也是一种效率。', '閉目養神，也是一種效率。', 'Resting is productive too.', 'Berehat juga sebahagian daripada kerja yang baik.', 'การพักก็เป็นส่วนหนึ่งของการทำงานที่ดี'],
      ['今天的你，值得好好歇一会儿。', '今天的你，值得好好歇一會兒。', 'You’ve earned this break.', 'Anda memang layak berehat.', 'คุณสมควรได้พักแล้ว'],
      ['阳光正好，心情也晒一晒。', '陽光正好，心情也曬一曬。', 'Let a little sunshine into your day.', 'Biarkan sedikit cahaya mentari menceriakan hari anda.', 'ปล่อยให้แดดอุ่น ๆ เติมใจสักหน่อย'],
      ['有什么开心的事，说来听听。', '有什麼開心的事，說來聽聽。', 'Something good happen today? Share it.', 'Ada berita gembira? Kongsilah.', 'วันนี้มีเรื่องดี ๆ ไหม เล่าให้เพื่อนฟังหน่อย'],
      ['充好电，下午再出发。', '充好電，下午再出發。', 'Recharge now, then go again.', 'Cas tenaga dahulu, petang kita mula semula.', 'ชาร์จพลังให้เต็ม บ่ายค่อยลุยต่อ'],
    ] },
    { from: 14, hi: ['下午好', '下午好', 'Good afternoon', 'Selamat petang', 'สวัสดีตอนบ่าย'], say: [
      ['有点困？来杯咖啡提提神。', '有點睏？來杯咖啡提提神。', 'Feeling sleepy? Time for a coffee.', 'Mengantuk? Masa untuk secawan kopi.', 'ง่วงไหม กาแฟสักแก้วช่วยได้'],
      ['站起来动一动，肩膀放松一下。', '站起來動一動，肩膀放鬆一下。', 'Stand up, stretch, and loosen those shoulders.', 'Bangun, regangkan badan dan rehatkan bahu.', 'ลุกขึ้นยืดเส้นยืดสาย ผ่อนคลายไหล่สักหน่อย'],
      ['今天已经过了一大半，稳稳做完就好。', '今天已經過了一大半，穩穩做完就好。', 'More than halfway there. Steady does it.', 'Sudah lebih separuh hari. Teruskan dengan tenang.', 'ผ่านมาเกินครึ่งวันแล้ว ค่อย ๆ ทำให้เสร็จ'],
      ['客户还在等回复吗？一句话也很贴心。', '客戶還在等回覆嗎？一句話也很貼心。', 'Anyone waiting for a reply? Even a short one helps.', 'Ada pelanggan menunggu jawapan? Balasan ringkas pun membantu.', 'มีลูกค้ารอคำตอบอยู่ไหม ตอบสั้น ๆ ก็ช่วยได้มาก'],
      ['忙归忙，心情也要照顾好。', '忙歸忙，心情也要照顧好。', 'Busy is fine. Look after yourself too.', 'Sibuk tidak mengapa, jaga diri juga.', 'ยุ่งได้ แต่อย่าลืมดูแลใจตัวเองด้วย'],
      ['来点下午茶，剩下的慢慢做。', '來點下午茶，剩下的慢慢做。', 'A little tea break, then on with the rest.', 'Minum petang sekejap, kemudian sambung.', 'พักจิบชาสักหน่อย แล้วค่อยทำต่อ'],
      ['先收掉一件小事，人就醒了。', '先收掉一件小事，人就醒了。', 'Finish one small thing to wake yourself up.', 'Siapkan satu kerja kecil, pasti rasa segar.', 'ทำเรื่องเล็ก ๆ ให้เสร็จสักอย่าง แล้วจะตื่นตัวขึ้น'],
      ['洗把脸，精神就回来了。', '洗把臉，精神就回來了。', 'Splash some water on your face and feel fresh again.', 'Basuh muka, terus rasa segar.', 'ล้างหน้าสักหน่อย ความสดชื่นก็กลับมา'],
      ['再检查一遍，少跑一趟。', '再檢查一遍，少跑一趟。', 'One more check can save a trip.', 'Semak sekali lagi, jimat satu perjalanan.', 'ตรวจอีกรอบ จะได้ไม่ต้องวิ่งซ้ำ'],
      ['水杯空了吗？去装满它。', '水杯空了嗎？去裝滿它。', 'Is your bottle empty? Go fill it up.', 'Botol air kosong? Pergi isi semula.', 'น้ำหมดแก้วหรือยัง ไปเติมกันเถอะ'],
      ['遇到难题，先停三秒再想。', '遇到難題，先停三秒再想。', 'Tricky problem? Pause for three seconds, then think.', 'Ada masalah sukar? Berhenti tiga saat, kemudian fikir.', 'เจอเรื่องยาก หยุดสามวินาทีแล้วค่อยคิด'],
      ['下午的你，也很可靠。', '下午的你，也很可靠。', 'Everyone’s glad to have you on the team.', 'Semua gembira anda ada dalam pasukan.', 'ทุกคนดีใจที่มีคุณอยู่ในทีม'],
      ['明天要用的，今天先准备好。', '明天要用的，今天先準備好。', 'Get tomorrow’s things ready today.', 'Sediakan keperluan esok hari ini.', 'เตรียมของสำหรับพรุ่งนี้ไว้ตั้งแต่วันนี้'],
      ['在外面跑的，路上小心。', '在外面跑的，路上小心。', 'If you’re out on the road, take care.', 'Kalau di luar, berhati-hati di jalan.', 'ถ้าออกไปข้างนอก เดินทางระวังด้วยนะ'],
      ['吃点水果，补补能量。', '吃點水果，補補能量。', 'Some fruit is a good pick-me-up.', 'Makan buah sedikit untuk tambah tenaga.', 'ทานผลไม้สักหน่อย เติมพลัง'],
      ['你帮的忙，大家都记得。', '你幫的忙，大家都記得。', 'People remember the help you give.', 'Bantuan anda sentiasa diingati.', 'ทุกคนจำได้ว่าคุณช่วยอะไรไว้'],
      ['别怕问，问清楚最省时间。', '別怕問，問清楚最省時間。', 'Don’t be shy to ask. It saves the most time.', 'Jangan segan bertanya. Itulah yang paling menjimatkan masa.', 'อย่ากลัวที่จะถาม ถามให้ชัดประหยัดเวลาที่สุด'],
      ['快到终点了，稳住。', '快到終點了，穩住。', 'Nearly there. Hold steady.', 'Hampir sampai. Kekal tenang.', 'ใกล้ถึงเส้นชัยแล้ว รักษาจังหวะไว้'],
      ['雨天路滑，出门慢一点。', '雨天路滑，出門慢一點。', 'If it’s raining, slow down out there.', 'Kalau hujan, pandu perlahan-lahan.', 'ถ้าฝนตก ถนนลื่น ไปช้า ๆ นะ'],
      ['笑一笑，下午过得快一点。', '笑一笑，下午過得快一點。', 'Smile. The afternoon goes faster.', 'Senyumlah, petang terasa lebih singkat.', 'ยิ้มหน่อย บ่ายจะผ่านไปไวขึ้น'],
    ] },
    { from: 18, hi: ['晚上好', '晚上好', 'Good evening', 'Selamat malam', 'สวัสดีตอนเย็น'], say: [
      ['今天辛苦了，谢谢你。', '今天辛苦了，謝謝你。', 'Thank you for your hard work today.', 'Terima kasih atas usaha anda hari ini.', 'วันนี้เหนื่อยหน่อยนะ ขอบคุณมาก'],
      ['不急的事，明天再做也可以。', '不急的事，明天再做也可以。', 'If it isn’t urgent, it can wait until tomorrow.', 'Kalau tidak segera, esok pun boleh.', 'ถ้าไม่ด่วน พรุ่งนี้ค่อยทำก็ได้'],
      ['还在忙？记得先吃点东西。', '還在忙？記得先吃點東西。', 'Still busy? Remember to eat something first.', 'Masih sibuk? Jangan lupa makan dahulu.', 'ยังยุ่งอยู่ไหม อย่าลืมทานอะไรก่อนนะ'],
      ['收个尾，早点回家陪家人。', '收個尾，早點回家陪家人。', 'Wrap things up and head home to your family.', 'Kemaskan kerja dan pulang kepada keluarga.', 'เก็บงานให้เรียบร้อย แล้วกลับบ้านไปหาครอบครัว'],
      ['回家路上注意安全。', '回家路上注意安全。', 'Get home safely.', 'Hati-hati dalam perjalanan pulang.', 'เดินทางกลับบ้านปลอดภัยนะ'],
      ['今天做完的每一件事都算数。', '今天做完的每一件事都算數。', 'Everything you finished today counts.', 'Setiap kerja yang siap hari ini bermakna.', 'ทุกอย่างที่ทำเสร็จวันนี้มีความหมาย'],
      ['把今天的收获记一笔，再下班。', '把今天的收穫記一筆，再下班。', 'Note one good thing from today before you go.', 'Catat satu perkara baik hari ini sebelum pulang.', 'จดเรื่องดี ๆ ของวันนี้ไว้สักอย่างก่อนกลับ'],
      ['今晚吃点好的，犒劳自己。', '今晚吃點好的，犒勞自己。', 'Treat yourself to a nice dinner tonight.', 'Makan sedap malam ini, hadiah untuk diri sendiri.', 'เย็นนี้ทานของอร่อย ให้รางวัลตัวเอง'],
      ['灯关好，门锁好，安心回家。', '燈關好，門鎖好，安心回家。', 'Lights off, doors locked, home with an easy mind.', 'Tutup lampu, kunci pintu, pulang dengan tenang.', 'ปิดไฟ ล็อกประตู แล้วกลับบ้านอย่างสบายใจ'],
      ['没做完也没关系，明天还有时间。', '沒做完也沒關係，明天還有時間。', 'Not finished? That’s fine. There’s tomorrow.', 'Belum siap? Tak mengapa, esok masih ada.', 'ยังไม่เสร็จก็ไม่เป็นไร พรุ่งนี้ยังมีเวลา'],
      ['晚风很舒服，出去走一走。', '晚風很舒服，出去走一走。', 'The evening breeze is lovely. Take a stroll.', 'Angin malam nyaman. Pergilah bersiar-siar.', 'ลมเย็นสบาย ออกไปเดินเล่นกัน'],
      ['今天有你在，事情顺了很多。', '今天有你在，事情順了很多。', 'Things ran smoother because you were here.', 'Semuanya lebih lancar kerana anda ada.', 'วันนี้งานราบรื่นขึ้นเพราะมีคุณ'],
      ['工作先放一放，生活也很重要。', '工作先放一放，生活也很重要。', 'Set work down for now. Life matters too.', 'Ketepikan kerja dahulu. Kehidupan juga penting.', 'วางงานไว้ก่อน ชีวิตก็สำคัญ'],
      ['跟家人说说今天的趣事。', '跟家人說說今天的趣事。', 'Tell your family something funny from today.', 'Ceritakan kisah lucu hari ini kepada keluarga.', 'เล่าเรื่องสนุก ๆ วันนี้ให้ที่บ้านฟังสิ'],
      ['肩膀放松，今天到这里就很好。', '肩膀放鬆，今天到這裡就很好。', 'Drop your shoulders. Today was enough.', 'Rehatkan bahu. Cukup untuk hari ini.', 'ผ่อนไหล่ลง วันนี้แค่นี้ก็ดีมากแล้ว'],
      ['还有急事？处理完就早点休息。', '還有急事？處理完就早點休息。', 'Something urgent? Sort it out, then get some rest.', 'Ada hal segera? Selesaikan, kemudian berehat.', 'มีเรื่องด่วนไหม จัดการเสร็จแล้วรีบพักนะ'],
      ['守店的你辛苦了，谢谢坚持。', '守店的你辛苦了，謝謝堅持。', 'Thank you for keeping things going this evening.', 'Terima kasih kerana masih bertugas malam ini.', 'ขอบคุณที่ยังดูแลงานอยู่ในเย็นนี้'],
      ['今天学到什么新东西了吗？', '今天學到什麼新東西了嗎？', 'Learn anything new today?', 'Ada belajar perkara baharu hari ini?', 'วันนี้ได้เรียนรู้อะไรใหม่บ้างไหม'],
      ['把烦恼留在门口，开心回家。', '把煩惱留在門口，開心回家。', 'Leave your worries at the door and go home happy.', 'Tinggalkan masalah di pintu, pulang dengan gembira.', 'ทิ้งเรื่องกังวลไว้ที่ประตู กลับบ้านอย่างมีความสุข'],
      ['平平安安的一天，就是好日子。', '平平安安的一天，就是好日子。', 'A safe, ordinary day is a good day.', 'Hari yang selamat ialah hari yang baik.', 'วันที่ปลอดภัยก็คือวันที่ดี'],
    ] },
    { from: 22, hi: ['夜深了', '夜深了', 'It’s getting late', 'Sudah lewat malam', 'ดึกแล้วนะ'], say: [
      ['还没休息？别太累了。', '還沒休息？別太累了。', 'Still up? Don’t push yourself too hard.', 'Belum berehat? Jangan terlalu penat.', 'ยังไม่พักเหรอ อย่าหักโหมนะ'],
      ['早点睡，明天再继续。', '早點睡，明天再繼續。', 'Get some sleep and pick it up tomorrow.', 'Tidur awal, sambung esok.', 'รีบเข้านอน พรุ่งนี้ค่อยทำต่อ'],
      ['工作可以等，身体最要紧。', '工作可以等，身體最要緊。', 'Work can wait. Your health comes first.', 'Kerja boleh tunggu, kesihatan lebih penting.', 'งานรอได้ สุขภาพสำคัญที่สุด'],
      ['喝杯温水，放松一下。', '喝杯溫水，放鬆一下。', 'Have some warm water and unwind.', 'Minum air suam dan bertenang.', 'ดื่มน้ำอุ่นสักแก้ว แล้วผ่อนคลาย'],
      ['这么晚还在，辛苦你了。', '這麼晚還在，辛苦你了。', 'Thank you for being here at this hour.', 'Terima kasih kerana masih di sini selewat ini.', 'ดึกแล้วยังอยู่ ขอบคุณที่เหนื่อยนะ'],
      ['把手机放下，好好睡一觉。', '把手機放下，好好睡一覺。', 'Put the phone down and sleep well.', 'Letakkan telefon dan tidur lena.', 'วางมือถือลง แล้วหลับให้สบาย'],
      ['明天的事，交给明天的你。', '明天的事，交給明天的你。', 'Leave tomorrow’s work to tomorrow’s you.', 'Serahkan urusan esok kepada diri anda esok.', 'เรื่องของพรุ่งนี้ ให้ตัวเราพรุ่งนี้จัดการ'],
      ['眼睛累了吧？让它歇一歇。', '眼睛累了吧？讓它歇一歇。', 'Tired eyes? Give them a rest.', 'Mata penat? Rehatkan sekejap.', 'ตาล้าแล้วใช่ไหม พักสายตาหน่อยนะ'],
      ['今天已经够努力了。', '今天已經夠努力了。', 'You’ve done enough for today.', 'Usaha anda hari ini sudah mencukupi.', 'วันนี้คุณพยายามมากพอแล้ว'],
      ['外面安静了，心也静一静。', '外面安靜了，心也靜一靜。', 'It’s quiet out. Let your mind settle too.', 'Di luar sudah sunyi. Tenangkan fikiran juga.', 'ข้างนอกเงียบแล้ว ให้ใจได้สงบด้วย'],
      ['睡前少看屏幕，会睡得更香。', '睡前少看螢幕，會睡得更香。', 'Less screen time before bed means better sleep.', 'Kurangkan skrin sebelum tidur untuk lena yang lebih baik.', 'ดูจอให้น้อยลงก่อนนอน จะหลับสบายขึ้น'],
      ['处理完这一件，就去休息吧。', '處理完這一件，就去休息吧。', 'Finish this one, then off to bed.', 'Siapkan yang ini, kemudian pergi berehat.', 'ทำเรื่องนี้เสร็จแล้วไปพักนะ'],
      ['夜里开车，请一定小心。', '夜裡開車，請一定小心。', 'Driving at night? Please take extra care.', 'Memandu waktu malam? Berhati-hatilah.', 'ขับรถกลางคืน ระวังให้มากนะ'],
      ['谢谢你的用心，晚安。', '謝謝你的用心，晚安。', 'Thank you for caring so much. Good night.', 'Terima kasih atas keprihatinan anda. Selamat malam.', 'ขอบคุณที่ใส่ใจ ราตรีสวัสดิ์'],
      ['记得设好闹钟，安心睡。', '記得設好鬧鐘，安心睡。', 'Set your alarm and sleep easy.', 'Kunci jam loceng dan tidur dengan tenang.', 'ตั้งนาฬิกาปลุกแล้วนอนให้สบายใจ'],
      ['愿你今晚有个好梦。', '願你今晚有個好夢。', 'Sweet dreams tonight.', 'Semoga bermimpi indah malam ini.', 'คืนนี้ขอให้ฝันดี'],
      ['想不通的事，睡一觉就清楚了。', '想不通的事，睡一覺就清楚了。', 'Can’t figure it out? Sleep on it.', 'Buntu? Tidur dahulu, esok pasti lebih jelas.', 'คิดไม่ออก นอนสักตื่นแล้วจะชัดขึ้น'],
      ['别忘了，你也需要被照顾。', '別忘了，你也需要被照顧。', 'Remember, you need looking after too.', 'Ingat, diri anda juga perlu dijaga.', 'อย่าลืมว่าคุณก็ต้องได้รับการดูแลเหมือนกัน'],
      ['城市睡了，你也早点歇吧。', '城市睡了，你也早點歇吧。', 'The city’s asleep. You should rest soon too.', 'Bandar sudah lena. Anda pun berehatlah.', 'เมืองหลับแล้ว คุณก็พักเร็ว ๆ นะ'],
      ['不着急的消息，明早再回。', '不著急的消息，明早再回。', 'Messages that aren’t urgent can wait till morning.', 'Mesej yang tidak segera boleh dibalas esok pagi.', 'ข้อความที่ไม่ด่วน ค่อยตอบพรุ่งนี้เช้า'],
    ] },
  ];
  const SEEN = 'houzy-greet-seen', PACK = 'houzy-greet-pack'; // 每个时段看过哪几句（一轮看完才重来）；今天的 AI 问候
  let picked = null, who = '', pack = null, asked = '', waiting = false; // 同一时段内不换句子，免得数据刷新时一直跳
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  function slot(now) {
    const my = new Date(now + 8 * 3600e3), h = my.getUTCHours();
    let s = SLOTS.length - 1; // 0–5 点算夜深
    SLOTS.forEach((x, i) => { if (h >= x.from) s = i; });
    return { day: my.toISOString().slice(0, 10), s };
  }
  // 今天的 AI 问候（按当天天气、节日写的）先用，看完了再用上面写好的
  function pick(now) {
    const { day, s } = slot(now), key = day + '/' + s;
    if (picked?.key === key) return picked;
    const p = pack?.day === day ? pack : null, fresh = p?.lines?.[SLOTS[s].from];
    const ai = (Array.isArray(fresh) ? fresh : []).filter(r => Array.isArray(r) && r.length === 5 && r.every(x => typeof x === 'string' && x)).map((r, i) => [day + 'a' + i, r]);
    const own = SLOTS[s].say.map((r, i) => [i, r]);
    const all = read(SEEN) || {};
    let seen = (Array.isArray(all[s]) ? all[s] : []).filter(id => typeof id === 'number' || String(id).startsWith(day));
    const left = list => list.filter(([id]) => !seen.includes(id));
    if (!left(ai).length && !left(own).length) seen = seen.slice(-1); // 新一轮也不和刚才那句一样
    const pool = left(ai).length ? left(ai) : left(own), [id, row] = pool[Math.floor(Math.random() * pool.length)];
    save(SEEN, { ...all, [s]: [...seen, id] });
    return picked = { key, s, row };
  }
  function get(name, lang, now = Date.now()) {
    const p = pick(now), l = Math.max(0, LANGS.indexOf(lang));
    return { hi: hello(name, l, p.s), say: p.row[l] };
  }
  const hello = (name, l, s) => { const hi = SLOTS[s].hi[l]; return name ? hi + (l < 2 ? '，' : l === 4 ? ' ' : ', ') + name : hi; };
  // 页面上放 data-greet="hi" / "say" 的格子；知道是谁以后叫 show(名字, sb)
  function draw() {
    if (!who) return;
    let lang = 'zh-CN'; try { lang = localStorage.getItem('houzy-lang') || lang; } catch (e) {}
    const g = waiting ? { hi: hello(who, Math.max(0, LANGS.indexOf(lang)), slot(Date.now()).s), say: '\u00a0' } : get(who, lang);
    document.querySelectorAll('[data-greet]').forEach(el => { el.textContent = g[el.dataset.greet]; el.hidden = false; });
  }
  // 拿今天的 AI 问候：最多等 1.2 秒，来不及就先显示写好的，下次打开再用。今天还没写就请后台写，不等它
  function load(sb) {
    const now = slot(Date.now()), key = now.day + '/' + now.s;
    pack ||= read(PACK);
    if (!sb || pack?.day === now.day || asked === key) return;
    asked = key; waiting = picked?.key !== key;
    const done = () => { if (waiting) { waiting = false; draw(); } };
    setTimeout(done, 1200);
    Promise.resolve(sb.rpc('staff_greeting_today')).then(({ data }) => {
      if (data?.day && data.lines && typeof data.lines === 'object') { pack = { day: data.day, lines: data.lines }; save(PACK, pack); }
      else if (data?.make) sb.functions.invoke('staff-greeting', { body: {} }).catch(() => {});
    }).catch(() => {}).then(done);
  }
  let client = null;
  document.addEventListener('visibilitychange', () => { if (!document.hidden && who) { load(client); draw(); } }); // App 放着没关，回来时换成当下的时段
  document.addEventListener('houzy-ui-lang', draw);
  window.StaffGreeting = { SLOTS, get, draw, show(name, sb) { try { who = name || who; client = sb || client; load(client); draw(); } catch (e) { console.error('[greeting]', e); } } }; // 问候出错不能影响正事
})();
